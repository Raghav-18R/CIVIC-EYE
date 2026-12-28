import {spawn} from 'node:child_process'
import {resolve} from 'node:path'
const child=spawn('mysqld',['--no-defaults','--datadir='+resolve('data/mysql'),'--bind-address=127.0.0.1','--port=33879','--mysqlx=OFF','--console'],{stdio:'inherit'})
child.on('exit',code=>process.exitCode=code??1)
