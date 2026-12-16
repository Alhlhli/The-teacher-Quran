'use strict';
// GitHub Pages has no Node runtime. Inject only a web key for production.
const fs=require('node:fs');
const path=require('node:path');
const {parseEnv}=require('node:util');
const root=path.resolve(__dirname,'..');
const envKey=file=>{
  const p=path.join(root,file);
  return fs.existsSync(p)?parseEnv(fs.readFileSync(p,'utf8')).QURANLAB_KEY:'';
};
function build(dest, productionKey=process.env.QURANLAB_PRODUCTION_KEY || envKey('.env.production.local')) {
  if(process.env.GITHUB_ACTIONS==='true' && !productionKey) throw Error('Missing production Web key');
  if(productionKey && (!/^qlk_v1_[\w.~-]+$/.test(productionKey) || productionKey===envKey('.env.development.local'))) {
    throw Error('Only a production Web key for https://alhlhli.github.io may be used.');
  }
  // A new output directory prevents stale files from reaching a deployment.
  fs.mkdirSync(dest);
  const assets=['Assets','icons','js','qcf4','sound','tafsir','vendor'];
  if(fs.existsSync(path.join(root,'Timing'))) assets.push('Timing');
  for(const dir of assets) fs.cpSync(path.join(root,dir),path.join(dest,dir),{recursive:true,
    filter:file=>!fs.lstatSync(file).isSymbolicLink() && !path.basename(file).startsWith('.')});
  for(const file of fs.readdirSync(root)){
    if(/^(?:[\w-]+\.(?:js|css|ico|ttf|woff2)|manifest\.webmanifest|QURANLAB-DATA-LICENSE\.txt)$/.test(file))
      fs.copyFileSync(path.join(root,file),path.join(dest,file));
  }
  let html=fs.readFileSync(path.join(root,'index.html'),'utf8');
  if(!html.includes('<head>') || html.includes('name="quranlab-web-key"')) throw Error('Unexpected key injection point');
  if(productionKey) html=html.replace('<head>','<head><meta name="quranlab-web-key" content="'+productionKey+'">');
  fs.writeFileSync(path.join(dest,'index.html'),html);
  fs.writeFileSync(path.join(dest,'.nojekyll'),'');
  console.log('Pages build:',dest,productionKey?'V4 configured':'Tilawa available. V4 requires a production Web key.');
}
if(require.main===module) build(path.resolve(process.argv[2]||'pages-dist'));
module.exports=build;
