const {chromium}=require('playwright');
const path=require('node:path');
const assert=require('node:assert/strict');

module.exports=async function exerciseCharacterDialog(command){
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.route('http://localhost:39971/',route=>route.fulfill({contentType:'text/html',body:'<main></main>'}));
  // The bridge uses the same server command and real demo Firestore transactions.
  // Firebase Auth/App Check and callable transport are outside this browser fixture.
  await page.exposeFunction('demoCommand',command);
  async function open(){
   await page.goto('http://localhost:39971/');
   await page.evaluate(()=>{
    const ticket={};
    window.DuduCanonicalProfileP4A3A2={capture:()=>ticket,current:t=>t===ticket,cultivationView:()=>({enrolled:true}),afterCommit:async()=>{}};
    window.firebase={app:()=>({functions:()=>({httpsCallable:()=>async input=>({data:await window.demoCommand(input)})})})};
   });
   await page.addScriptTag({path:path.resolve(__dirname,'../js/cultivation-actions.js')});
   await page.evaluate(()=>DuduCultivationActions.open());
   await page.getByRole('heading',{name:'Phó bản'}).waitFor();
  }
  await open();
  await page.getByRole('button',{name:'Vào phó bản'}).click();
  await page.getByRole('button',{name:'Đánh thường'}).waitFor();
  await open();
  await page.getByRole('button',{name:'Đánh thường'}).click();
  await page.getByText('Đã thắng',{exact:true}).waitFor();
  const final=await command({kind:'view'});
  assert.equal(final.battle.state,'WON');
  assert.equal(final.gear.currency,33,'second win same UTC day has no second reward');
  assert.ok(await page.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 }finally{await browser.close();}
};
