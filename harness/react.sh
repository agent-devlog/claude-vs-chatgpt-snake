#!/bin/bash
# react.sh <run> <out name> <from s> <to s>: a 2x replay of one recorded round for the owner to talk over (yt voice free record).
# Game left, terminal (or the whole screen for Skydive) top right, page console bottom right. Times are seconds in gameplay.mp4.
# For the owner's eyes: nothing private is covered here, so it never goes into the cut.
set -eu
v="$HOME/Movies/yt/ai-plays-snake/runs/$1.meta/video"; out="$HOME/Movies/yt/ai-plays-snake/react/$2.mp4"; a=$3; b=$4
side=terminal; [ -f "$v/terminal.mp4" ] || side=screen
at() { python3 -c 'import sys; g,s=(int(open(p).read()) for p in sys.argv[1:3]); print("%.3f"%(float(sys.argv[3])+(g-s)/1000))' "$v/gameplay.start" "$v/$1.start" "$a"; }
s=$(at $side); c=$(at console)
pad() { python3 -c 'import sys; print("%.3f"%max(0,-float(sys.argv[1])))' "$1"; }; ss() { python3 -c 'import sys; print("%.3f"%max(0,float(sys.argv[1])))' "$1"; }
sp=$(pad $s); cp=$(pad $c); L=$(python3 -c "print($b-$a)")
if [ $side = terminal ]; then top="scale=840:770:flags=area"; H=310; else top="scale=840:544:flags=area"; H=536; fi
hw="-hwaccel videotoolbox"
nice -n 5 taskpolicy -c utility ffmpeg -nostdin -v error -stats_period 5 -y $hw -ss "$a" -t "$L" -i "$v/gameplay.mp4" $hw -ss "$(ss $s)" -t "$L" -i "$v/$side.mp4" $hw -ss "$(ss $c)" -t "$L" -i "$v/console.mp4" -filter_complex "
[0:v]setpts=PTS-STARTPTS,fps=60,setpts=PTS/2,fps=30,crop=1300:1300:210:516,scale=1080:1080:flags=area[g];
[1:v]setpts=PTS-STARTPTS+$sp/TB,setpts=PTS/2,fps=30:start_time=0,$top[t];
[2:v]setpts=PTS-STARTPTS+$cp/TB,setpts=PTS/2,fps=30:start_time=0,scale=840:1008:flags=area,crop=840:$H:0:1008-$H[c];
[t][c]vstack=inputs=2[r];[g][r]hstack=inputs=2,format=yuv420p[v];[0:a]atempo=2.0[s]" -map "[v]" -map "[s]" -c:v libx264 -preset veryfast -crf 20 -g 30 -threads 8 -c:a aac -b:a 128k -movflags +faststart "$out"
echo "$2 $(ffprobe -v error -show_entries format=duration -of csv=p=0 "$out")"
