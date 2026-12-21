const fs=require("node:fs"),path=require("node:path");
const root=__dirname,out=path.join(root,"dist"),vendor=path.join(out,"vendor","ort");
fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(vendor,{recursive:true});
for(const f of fs.readdirSync(root,{withFileTypes:true}))if(f.isFile()&&/\.(html|css|js|mjs|txt|ipynb)$/.test(f.name))fs.copyFileSync(path.join(root,f.name),path.join(out,f.name));
const source=path.join(root,"node_modules","onnxruntime-web","dist");
for(const name of ["ort.webgpu.min.mjs","ort-wasm-simd-threaded.jsep.mjs","ort-wasm-simd-threaded.jsep.wasm"])fs.copyFileSync(path.join(source,name),path.join(vendor,name));
console.log("MEYDEN frontend + runtime ONNX épinglé générés dans dist");
