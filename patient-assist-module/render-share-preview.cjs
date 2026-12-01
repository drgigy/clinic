// Static, patient-independent artwork for messaging previews.
const {chromium}=require('playwright');
const fs=require('node:fs/promises');
const path=require('node:path');
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1200,height:630},deviceScaleFactor:1});
    const avatar=await fs.readFile(path.join(__dirname,'../doctor-assist-module/avatars/assistant-mouth-poses.png'));
    await page.setContent(`<!doctype html><html><head><style>
      *{box-sizing:border-box}body{margin:0;width:1200px;height:630px;background:#f3f8f7;color:#20322e;font-family:Arial,sans-serif;letter-spacing:0;position:relative;border-top:14px solid #13796b}
      main{padding:62px 64px;width:800px} .clinic{font-size:28px;font-weight:600;color:#47645c;margin:0 0 52px}h1{font-size:76px;line-height:1.05;margin:0 0 24px;font-weight:700}p{font-size:31px;line-height:1.45;margin:0;color:#47645c}.avatar{position:absolute;right:32px;top:125px;width:340px;height:340px;background-image:url(data:image/png;base64,${avatar.toString('base64')});background-size:200% 100%;background-position:left center}footer{position:absolute;bottom:0;left:0;right:0;height:92px;background:#13796b;color:white;display:flex;align-items:center;justify-content:space-between;padding:0 64px;font-size:23px}.tag{font-size:20px}
      </style></head><body><main><p class="clinic">Dr Gigy's Neuro Clinic</p><h1>Patient Assist</h1><p>Your health concerns,<br>in your own words.</p></main><div class="avatar"></div><footer><span>neuroclinic.woyz.in</span><span class="tag">Private voice interview</span></footer></body></html>`);
    await page.evaluate(()=>document.fonts.ready);
    await page.screenshot({path:path.join(__dirname,'share-preview.png')});
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
