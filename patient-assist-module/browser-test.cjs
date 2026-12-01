const {chromium}=require('playwright');
const http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),token='a'.repeat(64),second='b'.repeat(64);
(async()=>{
  const server=http.createServer(async(req,res)=>{try{const file=path.join(root,new URL(req.url,'http://local').pathname);if(!file.startsWith(root+path.sep))throw Error();res.setHeader('Content-Type',file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':file.endsWith('.png')?'image/png':'text/javascript');res.end(await fs.readFile(file));}catch{res.statusCode=404;res.end();}});
  await new Promise(resolve=>server.listen(8882,'127.0.0.1',resolve));let browser;
  try{
    browser=await chromium.launch({channel:'chrome',headless:true});const context=await browser.newContext({viewport:{width:1440,height:1000}});
    const saved=new Set(),clients=new Map(),errors=[];let failSave=true,submitted=0;
    await context.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:8882/')?r.continue():r.abort());
    await context.route('**/doctor-assist-live.js',r=>r.fulfill({contentType:'text/javascript',body:`export class DoctorAssistVoice{constructor(options){this.options=options;}async start(){await this.getConnection();this.options.onState('listening');}async finish(){return {audio:new Blob(['synthetic audio'],{type:'audio/webm'}),transcript:'Patient: synthetic history'};}async pause(){}async resume(){}release(){}}`}));
    await context.route('https://asia-south1-clinic-app-cccc0.cloudfunctions.net/patientAssist',async r=>{
      const t=r.request().headers()['x-patient-link'],b=r.request().postDataJSON();
      assert.ok(!r.request().headers().authorization);assert.ok(!('patientId' in b));assert.ok(!('note' in b));
      if(t!==token&&t!==second)return r.fulfill({status:410,json:{error:'This link has expired.'}});
      if(b.action==='info')return r.fulfill({json:saved.has(t)?{completed:true}:{patient:{name:'Synthetic Patient',age:'45',sex:'Female',patientId:'269901',mobile:'0000000000'}}});
      if(b.action==='voice'){assert.equal(b.language,'malayalam');clients.set(t,b.clientId);return r.fulfill({json:{token:'ephemeral-not-api-key',model:'synthetic'}});}
      assert.equal(b.action,'submit');assert.equal(b.clientId,clients.get(t));assert.equal(b.mimeType,'audio/webm');
      submitted++;
      if(failSave){failSave=false;return r.fulfill({status:503,json:{error:'Synthetic save failure'}});}
      saved.add(t);return r.fulfill({json:{saved:true}});
    });
    const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
    const shortCode=Buffer.from(token,'hex').toString('base64url');
    await page.goto('http://127.0.0.1:8882/p.html#'+shortCode);await page.locator('#consentLabel:visible').waitFor();
    assert.equal(new URL(page.url()).hash,'#'+token);
    assert.equal(await page.locator('#start').isDisabled(),true);assert.match(await page.locator('#patientMeta').textContent(),/269901/);
    for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
    assert.equal(await page.locator('header').count(),1);assert.equal(await page.locator('footer h1').count(),0);
    assert.match(await page.locator('footer').innerText(),/അടിയന്തര/);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await fs.mkdir('/private/tmp/patient-assist-qa',{recursive:true});await page.screenshot({path:'/private/tmp/patient-assist-qa/desktop.png'});
    await page.setViewportSize({width:390,height:844});await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));await page.screenshot({path:'/private/tmp/patient-assist-qa/mobile.png'});
    await page.locator('#consent').check();await page.locator('#start').click();await page.waitForFunction(()=>document.body.dataset.state==='active');
    await page.locator('#pause').click();assert.equal(await page.locator('#pause').textContent(),'Resume');await page.locator('#pause').click();
    await page.locator('#start').click();await page.locator('#retry:visible').waitFor();assert.equal(saved.size,0);
    page.once('dialog',d=>d.accept());await page.reload();await page.locator('#retry:visible').waitFor();assert.match(await page.locator('#status').textContent(),/recovered/);
    await page.locator('#retry').click();await page.waitForFunction(()=>document.body.dataset.state==='completed');assert.equal(saved.size,1);assert.equal(submitted,2);
    assert.equal(await page.locator('#identity').isVisible(),false);assert.equal(await page.locator('#start').isVisible(),false);
    await page.reload();await page.waitForFunction(()=>document.body.dataset.state==='completed');
    await page.goto('http://127.0.0.1:8882/patient-assist.html#'+second);await page.locator('#consentLabel:visible').waitFor();await page.locator('#consent').check();await page.locator('#start').click();await page.waitForFunction(()=>document.body.dataset.state==='active');await page.locator('#start').click();await page.waitForFunction(()=>document.body.dataset.state==='completed');assert.equal(saved.size,2);
    await page.goto('http://127.0.0.1:8882/patient-assist.html#'+'c'.repeat(64));await page.waitForFunction(()=>document.body.dataset.state==='invalid');assert.match(await page.locator('#status').textContent(),/expired/);
    await page.goto('http://127.0.0.1:8882/patient-assist.html');await page.waitForFunction(()=>document.body.dataset.state==='invalid');assert.equal(await page.locator('#identity').isVisible(),false);
    await page.goto('http://127.0.0.1:8882/p.html#invalid');await page.waitForFunction(()=>document.querySelector('#message').textContent.includes('incomplete'));
    await page.goto('http://127.0.0.1:8882/p.html');assert.equal(await page.locator('meta[property="og:image"]').getAttribute('content'),'https://neuroclinic.woyz.in/patient-assist-module/share-preview.png');
    assert.equal(await page.locator('#patientName').count(),0);
    assert.deepEqual(errors,[]);console.log('PASS: short-link redirect, generic preview, legacy links, private link identity, consent, default Malayalam, responsive layout, Pause/Resume, Stop, failed-save reload recovery, successful completion, fresh follow-up, expired/invalid links. Synthetic only.');
  }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
