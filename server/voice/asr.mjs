import sherpa from 'sherpa-onnx-node';
import {OggOpusDecoder} from 'ogg-opus-decoder';

import {join} from 'node:path';
const dir=process.argv[2], file=name=>join(dir,name);
const asr=new sherpa.OnlineRecognizer({
 featConfig:{sampleRate:16000,featureDim:80},
 modelConfig:{tokens:file('tokens.txt'),numThreads:1,provider:'cpu',debug:0,
 transducer:{encoder:file('encoder.int8.onnx'),decoder:file('decoder.onnx'),joiner:file('joiner.int8.onnx')}},
 decodingMethod:'greedy_search',enableEndpoint:0
});
let samples;
if(process.argv[3]==='test') samples=sherpa.readWave(file('test_wavs/0.wav')).samples;
else {
 const d=new OggOpusDecoder({sampleRate:16000});
 await d.ready;
 const chunks=[];
 for await(const chunk of process.stdin)chunks.push(chunk);
 const data=await d.decodeFile(new Uint8Array(Buffer.concat(chunks)));
 d.free();
 if(data.sampleRate!==16000||!data.samplesDecoded||data.samplesDecoded>16000*32)process.exit(2);
 samples=data.channelData[0];
}
const stream=asr.createStream();
stream.acceptWaveform({sampleRate:16000,samples});
stream.acceptWaveform({sampleRate:16000,samples:new Float32Array(8000)});
stream.inputFinished();
while(asr.isReady(stream))asr.decode(stream);
console.log(asr.getResult(stream).text.trim());
