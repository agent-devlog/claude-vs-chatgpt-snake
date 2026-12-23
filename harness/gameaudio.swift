// gameaudio.swift: record ONE app's sound (a process and all its descendants) with a Core Audio process tap.
//   gameaudio record --pid <main pid> --out <file.m4a>
// Records until SIGINT/SIGTERM, then writes AAC 48 kHz stereo .m4a and exits 0.
// stdout, one JSON line each:
//   {"event":"started","t":<epoch s of sample 0 of the file>,"sampleRate":..,"pids":[..]}
//   {"event":"done","file":..,"durationSec":..,"wallSec":..,"silentGapSec":..,"droppedSec":..,"ioCycles":..,"peak":..}
// Why a process tap (macOS 14.4+): it taps exactly the processes listed, so Chrome's "Audio Service" helper (a child
// of the main pid) is included and every other app, the other Chrome for Testing instances too, is not. The process
// list is re-read every second (helpers can start late or restart). A process tap only delivers audio while a tapped
// process has an output stream open, so each IO cycle is placed by its host time and the time between is written as
// zeros: the file is exactly wall time long, sample 0 = the "started" t. Capture goes to a float WAV next to the
// output, then afconvert (built into macOS) makes the AAC file.
// Permission: TCC "System Audio Recording Only" (kTCCServiceAudioCapture) for THIS binary. A terminal is not allowed
// to grant it (no usage string), so the binary re-launches itself with responsibility disclaimed and carries its own
// Info.plist. The grant is tied to the ad-hoc cdhash: every rebuild asks again (one Allow click). Without it, no
// audio arrives and the file is all silence (warned on stderr).
// Build: swiftc -O -o gameaudio gameaudio.swift -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __info_plist \
//          -Xlinker gameaudio-Info.plist && codesign -s - -f -i local.yt.gameaudio gameaudio
import Foundation
import CoreAudio
import AVFoundation
import Darwin

func fail(_ s: String) -> Never { FileHandle.standardError.write((s + "\n").data(using: .utf8)!); exit(1) }
func warn(_ s: String) { FileHandle.standardError.write((s + "\n").data(using: .utf8)!) }
func emit(_ d: [String: Any]) {
  let j = try! JSONSerialization.data(withJSONObject: d, options: [.sortedKeys])
  print(String(data: j, encoding: .utf8)!); fflush(stdout)
}
func chk(_ e: OSStatus, _ what: String) { if e != noErr { fail("\(what) failed: OSStatus \(e)") } }

// TCC asks the "responsible" app (the terminal that started us) for the audio-capture right, and a terminal has no
// NSAudioCaptureUsageDescription, so the tap is refused without a prompt. Re-launch ourselves with responsibility
// disclaimed: then TCC checks this binary (identifier local.yt.gameaudio, usage string embedded in __info_plist).
// The parent forwards SIGINT/SIGTERM to the child and exits with its status; stdout/stderr are shared.
if ProcessInfo.processInfo.environment["GAMEAUDIO_CHILD"] == nil {
  typealias Disclaim = @convention(c) (UnsafeMutablePointer<posix_spawnattr_t?>, Int32) -> Int32
  guard let sym = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "responsibility_spawnattrs_setdisclaim") else { fail("no responsibility_spawnattrs_setdisclaim") }
  let setDisclaim = unsafeBitCast(sym, to: Disclaim.self)
  var attr: posix_spawnattr_t? = nil
  posix_spawnattr_init(&attr)
  _ = setDisclaim(&attr, 1)
  var exe = [CChar](repeating: 0, count: Int(PATH_MAX)); var sz = UInt32(exe.count)
  _NSGetExecutablePath(&exe, &sz)
  let path = String(cString: exe)
  let argv: [UnsafeMutablePointer<CChar>?] = CommandLine.arguments.map { strdup($0) } + [nil]
  let envStrings: [String] = ProcessInfo.processInfo.environment.map { (k, v) -> String in k + "=" + v } + ["GAMEAUDIO_CHILD=1"]
  let envp: [UnsafeMutablePointer<CChar>?] = envStrings.map { strdup($0) } + [nil]
  var child: pid_t = 0
  let rc = posix_spawn(&child, path, nil, &attr, argv, envp)
  if rc != 0 { fail("posix_spawn failed: \(rc)") }
  signal(SIGINT, SIG_IGN); signal(SIGTERM, SIG_IGN)
  let fwd = [SIGINT, SIGTERM].map { sig -> DispatchSourceSignal in
    let s = DispatchSource.makeSignalSource(signal: sig, queue: .main); s.setEventHandler { kill(child, sig) }; s.resume(); return s }
  DispatchQueue.global().async {
    var st: Int32 = 0
    while waitpid(child, &st, 0) == -1 && errno == EINTR {}
    _ = fwd
    exit((st & 0x7f) == 0 ? (st >> 8) & 0xff : 1)
  }
  dispatchMain()
}
let args = CommandLine.arguments
func arg(_ k: String) -> String? { if let i = args.firstIndex(of: k), i + 1 < args.count { return args[i + 1] }; return nil }
guard args.count > 1, args[1] == "record", let pidS = arg("--pid"), let rootPid = Int32(pidS), let outPath = arg("--out")
else { fail("usage: gameaudio record --pid <main pid> --out <file.m4a>") }
let outURL = URL(fileURLWithPath: outPath)
let wavURL = outURL.deletingPathExtension().appendingPathExtension("capture.wav")

// ---- process tree ----
func descendants(of root: pid_t) -> Set<pid_t> {
  let n = proc_listallpids(nil, 0)
  var pids = [pid_t](repeating: 0, count: Int(n) + 64)
  let got = proc_listallpids(&pids, Int32(pids.count * MemoryLayout<pid_t>.size))
  var parent = [pid_t: pid_t]()
  for p in pids.prefix(Int(got)) where p > 0 {
    var info = proc_bsdinfo()
    if proc_pidinfo(p, PROC_PIDTBSDINFO, 0, &info, Int32(MemoryLayout<proc_bsdinfo>.size)) > 0 { parent[p] = pid_t(info.pbi_ppid) }
  }
  var set: Set<pid_t> = [root], grew = true
  while grew { grew = false; for (p, pp) in parent where set.contains(pp) && !set.contains(p) { set.insert(p); grew = true } }
  return set
}
func addr(_ sel: AudioObjectPropertySelector) -> AudioObjectPropertyAddress {
  AudioObjectPropertyAddress(mSelector: sel, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
}
// Core Audio process objects (one per process that has talked to coreaudiod) whose pid is in the tree
func processObjects(_ tree: Set<pid_t>) -> [(AudioObjectID, pid_t)] {
  var a = addr(kAudioHardwarePropertyProcessObjectList), size: UInt32 = 0
  guard AudioObjectGetPropertyDataSize(AudioObjectID(kAudioObjectSystemObject), &a, 0, nil, &size) == noErr, size > 0 else { return [] }
  var ids = [AudioObjectID](repeating: 0, count: Int(size) / MemoryLayout<AudioObjectID>.size)
  guard AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &a, 0, nil, &size, &ids) == noErr else { return [] }
  var out: [(AudioObjectID, pid_t)] = []
  for id in ids {
    var pa = addr(kAudioProcessPropertyPID), pid: pid_t = 0, ps = UInt32(MemoryLayout<pid_t>.size)
    if AudioObjectGetPropertyData(id, &pa, 0, nil, &ps, &pid) == noErr, tree.contains(pid) { out.append((id, pid)) }
  }
  return out.sorted { $0.0 < $1.0 }
}

if kill(rootPid, 0) != 0 { fail("no process with pid \(rootPid)") }
let debug = ProcessInfo.processInfo.environment["GAMEAUDIO_DEBUG"] != nil
var current = processObjects(descendants(of: rootPid))
if debug { warn("tree \(descendants(of: rootPid).sorted()) objects \(current)") }

// ---- tap on the tree's processes, inside a private aggregate device ----
func makeDesc(_ objs: [(AudioObjectID, pid_t)]) -> CATapDescription {
  let d = CATapDescription(stereoMixdownOfProcesses: objs.map { $0.0 })
  d.name = "gameaudio-\(rootPid)"; d.isPrivate = true; d.muteBehavior = .unmuted
  return d
}
let tapDesc = makeDesc(current)
var tapID = AudioObjectID(kAudioObjectUnknown)
chk(AudioHardwareCreateProcessTap(tapDesc, &tapID), "AudioHardwareCreateProcessTap")

func getString(_ obj: AudioObjectID, _ sel: AudioObjectPropertySelector) -> String {
  var a = addr(sel), s = UInt32(MemoryLayout<CFString>.size)
  var v: Unmanaged<CFString>? = nil
  chk(AudioObjectGetPropertyData(obj, &a, 0, nil, &s, &v), "get string \(sel)")
  return v!.takeRetainedValue() as String
}
var fa = addr(kAudioTapPropertyFormat), fsz = UInt32(MemoryLayout<AudioStreamBasicDescription>.size)
var tapASBD = AudioStreamBasicDescription()
chk(AudioObjectGetPropertyData(tapID, &fa, 0, nil, &fsz, &tapASBD), "get tap format")
let tapUID = getString(tapID, kAudioTapPropertyUID)

var da = addr(kAudioHardwarePropertyDefaultSystemOutputDevice), dev = AudioObjectID(0), dsz = UInt32(MemoryLayout<AudioObjectID>.size)
chk(AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &da, 0, nil, &dsz, &dev), "default output device")
let outUID = getString(dev, kAudioDevicePropertyDeviceUID)

let aggDict: [String: Any] = [
  kAudioAggregateDeviceNameKey: "gameaudio-\(rootPid)",
  kAudioAggregateDeviceUIDKey: "gameaudio-\(rootPid)-\(UUID().uuidString)",
  kAudioAggregateDeviceMainSubDeviceKey: outUID,
  kAudioAggregateDeviceIsPrivateKey: true,
  kAudioAggregateDeviceIsStackedKey: false,
  kAudioAggregateDeviceTapAutoStartKey: true,
  kAudioAggregateDeviceSubDeviceListKey: [[kAudioSubDeviceUIDKey: outUID]],
  kAudioAggregateDeviceTapListKey: [[kAudioSubTapDriftCompensationKey: true, kAudioSubTapUIDKey: tapUID]],
]
var aggID = AudioObjectID(kAudioObjectUnknown)
chk(AudioHardwareCreateAggregateDevice(aggDict as CFDictionary, &aggID), "AudioHardwareCreateAggregateDevice")
func cleanup() { AudioHardwareDestroyAggregateDevice(aggID); AudioHardwareDestroyProcessTap(tapID) }

// ---- writer (off the IO thread) ----
// A process tap only delivers IO cycles while a tapped process has an output stream open (Chrome opens it on the
// first sound and closes it some seconds after the last). So every cycle is placed by its host time on a wall clock
// that starts at the "started" moment, and the time between cycles is written as zeros.
guard let inFmt = AVAudioFormat(streamDescription: &tapASBD) else { cleanup(); fail("unsupported tap format") }
let rate = inFmt.sampleRate
let bufFmt = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: rate, channels: 2, interleaved: false)!
let fileSettings: [String: Any] = [AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: rate, AVNumberOfChannelsKey: 2,
  AVLinearPCMBitDepthKey: 32, AVLinearPCMIsFloatKey: true, AVLinearPCMIsNonInterleaved: false, AVLinearPCMIsBigEndianKey: false]
let wavFile: AVAudioFile
do {
  try? FileManager.default.removeItem(at: wavURL)
  wavFile = try AVAudioFile(forWriting: wavURL, settings: fileSettings, commonFormat: .pcmFormatFloat32, interleaved: false)
} catch { cleanup(); fail("cannot write \(wavURL.path): \(error)") }

let q = DispatchQueue(label: "writer")
var framesWritten: Int64 = 0, gapFrames: Int64 = 0, droppedFrames: Int64 = 0, ioCycles = 0, peak: Float = 0
var tb = mach_timebase_info_data_t(); mach_timebase_info(&tb)
func machSec(_ t: UInt64) -> Double { Double(t) * Double(tb.numer) / Double(tb.denom) / 1e9 }
let machToWall = Date().timeIntervalSince1970 - machSec(mach_absolute_time())   // fixed for the whole run
let padTolerance = Int64(rate * 0.010), dropTolerance = Int64(rate * 0.050)
func writeZeros(_ n: Int64) {
  var left = n
  while left > 0 {
    let c = AVAudioFrameCount(min(left, 48000))
    let b = AVAudioPCMBuffer(pcmFormat: bufFmt, frameCapacity: c)!; b.frameLength = c
    for ch in 0..<2 { memset(b.floatChannelData![ch], 0, Int(c) * 4) }
    try? wavFile.write(from: b); left -= Int64(c)
  }
  framesWritten += n
}
// copy one IO cycle into a non-interleaved stereo float buffer, whatever the tap's layout
func copyIn(_ abl: UnsafePointer<AudioBufferList>, frames: Int) -> AVAudioPCMBuffer? {
  guard frames > 0, let b = AVAudioPCMBuffer(pcmFormat: bufFmt, frameCapacity: AVAudioFrameCount(frames)) else { return nil }
  b.frameLength = AVAudioFrameCount(frames)
  let l = b.floatChannelData![0], r = b.floatChannelData![1]
  memset(l, 0, frames * 4); memset(r, 0, frames * 4)
  let list = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: abl))
  if list.count >= 2 {               // non-interleaved
    for (i, dst) in [l, r].enumerated() {
      let buf = list[i]; guard let src = buf.mData?.assumingMemoryBound(to: Float.self) else { continue }
      dst.update(from: src, count: min(frames, Int(buf.mDataByteSize) / 4))
    }
  } else if list.count == 1 {        // interleaved (or mono)
    let buf = list[0], ch = max(1, Int(buf.mNumberChannels))
    guard let src = buf.mData?.assumingMemoryBound(to: Float.self) else { return b }
    for f in 0..<min(frames, Int(buf.mDataByteSize) / 4 / ch) { l[f] = src[f * ch]; r[f] = src[f * ch + (ch > 1 ? 1 : 0)] }
  }
  return b
}

var startWall = 0.0
var procID: AudioDeviceIOProcID? = nil
let ioQueue = DispatchQueue(label: "io", qos: .userInteractive)
chk(AudioDeviceCreateIOProcIDWithBlock(&procID, aggID, ioQueue) { _, inData, inTime, _, _ in
  let list = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: inData))
  guard list.count > 0 else { return }
  let ch = list.count >= 2 ? 1 : max(1, Int(list[0].mNumberChannels))
  let frames = Int(list[0].mDataByteSize) / 4 / ch
  let hostWall = machSec(inTime.pointee.mHostTime) + machToWall
  guard let buf = copyIn(inData, frames: frames) else { return }
  q.async {
    ioCycles += 1
    let target = Int64(((hostWall - startWall) * rate).rounded())
    let diff = target - framesWritten
    var skip = 0
    if diff > padTolerance { writeZeros(diff); gapFrames += diff }            // no IO for a while: silence
    else if diff < -dropTolerance { skip = min(frames, Int(-diff)); droppedFrames += Int64(skip) }  // ahead of wall time
    if skip < frames {
      if skip > 0 {
        let b = AVAudioPCMBuffer(pcmFormat: bufFmt, frameCapacity: AVAudioFrameCount(frames - skip))!
        b.frameLength = AVAudioFrameCount(frames - skip)
        for c in 0..<2 { b.floatChannelData![c].update(from: buf.floatChannelData![c] + skip, count: frames - skip) }
        try? wavFile.write(from: b)
      } else { try? wavFile.write(from: buf) }
      framesWritten += Int64(frames - skip)
    }
    let l = buf.floatChannelData![0], r = buf.floatChannelData![1]
    for i in 0..<frames { peak = max(peak, abs(l[i]), abs(r[i])) }
  }
}, "AudioDeviceCreateIOProcIDWithBlock")
chk(AudioDeviceStart(aggID, procID), "AudioDeviceStart")
startWall = Date().timeIntervalSince1970   // sample 0 of the file is this moment
emit(["event": "started", "t": (startWall * 1000).rounded() / 1000, "sampleRate": rate, "pids": current.map { Int($0.1) }])

// re-read the process tree every second and retarget the tap if it changed (helpers start late or restart)
let refresh = DispatchSource.makeTimerSource(queue: .main)
refresh.schedule(deadline: .now() + 1, repeating: 1)
refresh.setEventHandler {
  if debug { q.async { warn("io cycles \(ioCycles) written \(Double(framesWritten) / rate)s gaps \(Double(gapFrames) / rate)s") } }
  let now = processObjects(descendants(of: rootPid))
  if now.map({ $0.0 }) != current.map({ $0.0 }) && !now.isEmpty {
    var a = addr(kAudioTapPropertyDescription)
    let d = makeDesc(now); d.uuid = tapDesc.uuid
    var ref: CATapDescription = d
    let e = withUnsafeMutablePointer(to: &ref) {
      AudioObjectSetPropertyData(tapID, &a, 0, nil, UInt32(MemoryLayout<CATapDescription>.size), $0)
    }
    if e == noErr { current = now; if debug { warn("tap now on \(now)") } } else { warn("tap retarget failed: \(e)") }
  }
}
refresh.resume()

func stop() {
  let stopWall = Date().timeIntervalSince1970
  refresh.cancel()
  AudioDeviceStop(aggID, procID)
  if let p = procID { AudioDeviceDestroyIOProcID(aggID, p) }
  cleanup()
  q.sync {
    let want = Int64(((stopWall - startWall) * rate).rounded())   // run the file to the stop moment
    if want > framesWritten { let n = want - framesWritten; writeZeros(n); gapFrames += n }
  }
  if ioCycles == 0 {
    warn("warning: no audio arrived at all. Either the app made no sound, or gameaudio lacks the audio capture permission (System Settings > Privacy & Security > Screen & System Audio Recording > System Audio Recording Only).")
  }
  wavFile.close()
  try? FileManager.default.removeItem(at: outURL)
  let p = Process()
  p.executableURL = URL(fileURLWithPath: "/usr/bin/afconvert")
  p.arguments = ["-f", "m4af", "-d", "aac@48000", "-b", "192000", "-c", "2", wavURL.path, outURL.path]
  do { try p.run(); p.waitUntilExit() } catch { fail("afconvert: \(error)") }
  if p.terminationStatus != 0 { fail("afconvert exited \(p.terminationStatus); capture kept at \(wavURL.path)") }
  try? FileManager.default.removeItem(at: wavURL)
  let r3 = { (x: Double) in (x * 1000).rounded() / 1000 }
  emit(["event": "done", "file": outURL.path, "durationSec": r3(Double(framesWritten) / rate), "wallSec": r3(stopWall - startWall),
        "silentGapSec": r3(Double(gapFrames) / rate), "droppedSec": r3(Double(droppedFrames) / rate), "ioCycles": ioCycles,
        "peak": r3(Double(peak)), "pids": current.map { Int($0.1) }])
  exit(0)
}

signal(SIGINT, SIG_IGN); signal(SIGTERM, SIG_IGN)
let sigs = [SIGINT, SIGTERM].map { DispatchSource.makeSignalSource(signal: $0, queue: .main) }
for s in sigs { s.setEventHandler { stop() }; s.resume() }
dispatchMain()
