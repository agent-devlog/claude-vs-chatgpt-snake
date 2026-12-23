node record.mjs $1 &
rec=$!
sleep 0.4
node click.mjs 399 628
node run.mjs | tee game$1.log
sleep 4
kill -INT $rec
wait $rec
bash encode.sh $1
