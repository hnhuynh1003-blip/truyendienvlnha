// node --test tests/auth-v2.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');
const src = fs.readFileSync(path.join(__dirname, '../js/auth-v2.js'), 'utf8');

function harness(options = {}) {
  let onChange, record;
  const account = {
    currentUser: null,
    onAuthStateChanged(cb) { onChange = cb; },
    signOut: async function() { this.currentUser = null; await onChange(null); }
  };
  const authFactory = Object.assign(() => account, { GoogleAuthProvider: class {} });
  const elements = {};
  const logs = [];
  const snapshot = () => ({exists: !!record, data: () => record});
  const firestore = {
    collection: () => ({doc: uid => ({
      get: async () => options.profileGet ? options.profileGet(record,uid) : snapshot()
    })}),
    runTransaction: async callback => {
      if(options.transactionError)throw options.transactionError;
      const writes=[];
      const tx={
        get: async () => {
          options.transactionBeforeGet?.(value=>{record=value;});
          return snapshot();
        },
        set: (_ref,data) => writes.push(data)
      };
      const result=await callback(tx);
      for(const data of writes)record=data;
      return result;
    }
  };
  const context = {
    IS_SANDBOX_MODE: false,
    DUDU_ACCOUNT_APPROVAL_V1_READY: !!options.approvalGate,
    DUDU_ACCOUNT_INVITES_R11_READY: !!options.invitationGate,
    DuduAccountApprovalV1: options.approvalHelper,
    DuduAccountInviteR11: options.inviteHelper,
    duduSyncEpubAccessR11: options.onEpub,
    DuduFirestoreProfileFallbackV567: options.enableFallback ? require('../js/firestore-profile-fallback-v56-7.js') : undefined,
    setTimeout: options.setTimeout || setTimeout, clearTimeout, AbortController, performance,
    fetch: options.fetch || (async () => { throw new Error('No mock HTTP route'); }),
    firebase: {
      auth: authFactory,
      firestore: () => firestore
    },
    DuduProfileSaveC23: require('../js/profile-save-c23.js'),
    document: {
      createElement: () => ({style:{},addEventListener(){}}),
      getElementById: id => (elements[id] ||= {
        style: {}, textContent: '', value: '', disabled: false, focused: false,
        focus() { this.focused = true; }, insertAdjacentElement() {}
      })
    },
    localStorage: { getItem: key => options.storage?.get(key) ?? null },
    currentUsername: 'legacy-user',
    userProfile: { username: 'guest', role: 'reader', name: 'Guest', storyStates: {}, collectedCharacters: {} },
    chatHistories: { old: [] },
    activeChatNovelId: 'previous',
    scopedLocalKey: k => k,
    loadScopedInteractionState: () => {},
    applyUserRole: () => logs.push('apply'),
    renderHome: () => logs.push('home'),
    updatePhoneUI: () => {},
    updateActiveModelInfo: () => {},
    openAuthModal: () => {},
    closeModals: () => {},
    console, JSON
  };
  context.window = context;
  vm.runInNewContext(src, context);
  context.DuduAuth.init();
  return {
    context, account, elements, profile:()=>record,
    login: async (uid, claims, profile = null) => {
      record = profile;
      const user = {
        uid, email: uid + '@example.test', displayName: uid,
        getIdTokenResult: async () => ({ claims }),
        getIdToken: async () => 'mock-firebase-id-token'
      };
      account.currentUser = user;
      await onChange(user);
    },
    logout: async () => { await account.signOut(); }
  };
}

test('a profile-supplied admin role cannot grant author access', async () => {
  const h = harness();
  await h.login('reader-1', {}, { role: 'admin', name: 'Reader', currency: 1 });
  assert.equal(h.context.currentUsername, 'reader-1');
  assert.equal(h.context.userProfile.role, 'reader');
  assert.equal(h.context.DuduAuth.isAdmin(), false);
  assert.equal(h.context.DuduAuth.isReady(), true);
});

test('admin requires an authenticated verified custom claim', async () => {
  const h = harness();
  await h.login('author-1', { admin: true }, { role: 'reader', name: 'Author' });
  assert.equal(h.context.DuduAuth.isAdmin(), true);
  assert.equal(h.context.userProfile.role, 'admin');
  await h.logout();
  assert.equal(h.context.DuduAuth.isAdmin(), false);
  assert.equal(h.context.DuduAuth.isReady(), false);
  assert.equal(h.context.currentUsername, '');
});

test('switching accounts resets chat state instead of reusing a previous profile', async () => {
  const h = harness();
  await h.login('reader-a', {}, { name: 'A', storyStates: { one: {} } });
  h.context.chatHistories = { 'one::npc': [{ text: 'private message' }] };
  await h.login('reader-b', {}, { name: 'B', storyStates: {} });
  assert.equal(h.context.userProfile.name, 'B');
  assert.equal(h.context.chatHistories['one::npc'], undefined);
  assert.equal(h.context.currentUsername, 'reader-b');
});

test('private browsing: missing email and password show immediate, focused feedback', async () => {
  const h = harness();
  let calls = 0;
  h.account.signInWithEmailAndPassword = async () => { calls++; };
  await h.context.DuduAuth.email(false);
  assert.match(h.elements['auth-status-message'].textContent, /chưa nhập email/i);
  assert.equal(h.elements['auth-email'].focused, true);
  assert.equal(calls, 0);
  h.context.document.getElementById('auth-email').value = 'reader@example.test';
  await h.context.DuduAuth.email(false);
  assert.match(h.elements['auth-status-message'].textContent, /chưa nhập mật khẩu/i);
  assert.equal(h.elements['auth-password'].focused, true);
  assert.equal(calls, 0);
});

test('private browsing: explicit email credentials authenticate without prior saved session', async () => {
  const h = harness();
  const entries = [];
  h.account.signInWithEmailAndPassword = async (email, password) => {
    entries.push({ email, password, disabled: h.elements['auth-email-login-btn'].disabled });
    return {};
  };
  h.context.document.getElementById('auth-email').value = '  reader@example.test  ';
  h.context.document.getElementById('auth-password').value = 'six-char-password';
  await h.context.DuduAuth.email(false);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].email, 'reader@example.test');
  assert.equal(entries[0].password, 'six-char-password');
  assert.equal(entries[0].disabled, true);
  assert.match(h.elements['auth-status-message'].textContent, /Đã xác thực/i);
  assert.equal(h.elements['auth-email-login-btn'].disabled, false);
  assert.equal(h.elements['auth-password'].value, '');
});

test('private browsing: Firebase invalid credentials show an actionable message', async () => {
  const h = harness();
  h.account.signInWithEmailAndPassword = async () => {
    throw { code: 'auth/invalid-credential' };
  };
  h.context.document.getElementById('auth-email').value = 'reader@example.test';
  h.context.document.getElementById('auth-password').value = 'wrong-password';
  await h.context.DuduAuth.email(false);
  assert.match(h.elements['auth-status-message'].textContent, /Email hoặc mật khẩu chưa đúng/);
  assert.equal(h.elements['auth-email-login-btn'].disabled, false);
});

test('successful Google identity appears before slow Firestore read and is never shown as Guest', async () => {
  let resolveProfile;
  const pending = new Promise(resolve => { resolveProfile = resolve; });
  const h = harness({ profileGet: () => pending });
  const login = h.login('google-uid', {}, null);
  // Promise.all pauses on Firestore; authenticated account label must already be visible.
  await Promise.resolve();
  assert.match(h.elements['account-status-btn'].textContent, /google-uid.*Đang tải/);
  assert.match(h.elements['profile-account-id'].textContent, /Firebase UID/);
  assert.equal(h.context.DuduAuth.isReady(), false);
  resolveProfile({ exists: false });
  await login;
  assert.equal(h.context.DuduAuth.isReady(), true);
  assert.equal(h.profile().username,'google-uid');
  assert.doesNotMatch(h.elements['account-status-btn'].textContent, /Khách|Lỗi hồ sơ/);
  assert.equal(h.elements['auth-status-message'].textContent.includes('Không thể'), false);
});

test('first-time reader creates an owned Firestore profile before becoming ready to buy', async () => {
  const h=harness();
  await h.login('new-reader',{},null);
  assert.equal(h.context.DuduAuth.isReady(),true);
  assert.equal(h.context.DuduAuth.isAdmin(),false);
  assert.equal(h.profile().username,'new-reader');
  assert.equal(h.profile().currency,50);
  assert.deepEqual(h.profile().inventory,[]);
  assert.equal(h.profile().role,undefined,'profile never grants its own admin rights');
});

test('AUTH-A1 pending identity never reads or creates a gameplay profile', async () => {
  let reads = 0, checks = 0;
  const h = harness({
    approvalGate: true,
    approvalHelper: {check: async () => { checks++; return {approved:false,status:'pending'}; }},
    profileGet: () => { reads++; return {exists:false}; }
  });
  await h.login('new-pending',{},null);
  assert.equal(checks,1);
  assert.equal(reads,0,'no profile fetch may happen before approval');
  assert.equal(h.profile(),null,'no first-sign-in bonus or profile bootstrap');
  assert.equal(h.context.DuduAuth.isReady(),false);
  assert.equal(h.context.DuduAuth.isAdmin(),false);
  assert.match(h.elements['auth-status-message'].textContent,/chờ chủ sở hữu/i);
  assert.match(h.elements['auth-approval-pending-a1'].textContent,/chờ chủ sở hữu/i);
});

test('AUTH-A1 approved identity may load its own profile', async () => {
  let checks=0;
  const h=harness({approvalGate:true,
    approvalHelper:{check:async()=>{checks++;return {approved:true,status:'approved'};}}});
  await h.login('approved-reader',{},null);
  assert.equal(checks,1);
  assert.equal(h.context.DuduAuth.isReady(),true);
  assert.equal(h.profile().username,'approved-reader');
});

test('AUTH-A1 rejected identity cannot bootstrap and is not ready', async () => {
  const h=harness({approvalGate:true,
    approvalHelper:{check:async()=>({approved:false,status:'rejected'})}});
  await h.login('rejected-reader',{},null);
  assert.equal(h.context.DuduAuth.isReady(),false);
  assert.equal(h.profile(),null);
  assert.match(h.elements['auth-status-message'].textContent,/chưa được chấp thuận/i);
});

test('profile created in another tab wins over the missing-profile device backup', async () => {
  const h=harness({
    transactionBeforeGet:set=>set({username:'reader-c',name:'Cloud Owner',
      currency:777,inventory:[{id:'existing-item'}],quests:[],storyStates:{}})
  });
  await h.login('reader-c',{},null);
  assert.equal(h.context.DuduAuth.isReady(),true);
  assert.equal(h.context.userProfile.currency,777);
  assert.equal(h.profile().currency,777);
  assert.equal(h.context.userProfile.inventory[0].id,'existing-item');
});

test('reader profile bootstrap denied by Rules does not unlock economy actions', async () => {
  const error=Object.assign(new Error('Missing or insufficient permissions'),
    {code:'permission-denied'});
  const h=harness({transactionError:error});
  await h.login('blocked-reader',{},null);
  assert.equal(h.context.DuduAuth.isReady(),false);
  assert.match(h.elements['auth-status-message'].textContent,/từ chối tạo hồ sơ/);
  assert.equal(h.profile(),null);
});

test('Firestore permission denied keeps Firebase identity, reports failure, and refuses author rights', async () => {
  const denied = Object.assign(new Error('denied'), { code: 'permission-denied' });
  const h = harness({ profileGet: async () => { throw denied; } });
  await h.login('owner-google', { admin: true }, null);
  assert.equal(h.context.DuduAuth.isReady(), false);
  assert.equal(h.context.DuduAuth.isAdmin(), false);
  assert.equal(h.context.currentUsername, 'owner-google');
  assert.match(h.elements['account-status-btn'].textContent, /owner-google.*Lỗi hồ sơ/);
  assert.match(h.elements['auth-status-message'].textContent, /Firestore từ chối/i);
  assert.equal(h.elements['auth-retry-profile-btn'].style.display, 'block');
});

test('a never-resolving profile cannot leave authenticated user displayed as Guest indefinitely', async () => {
  const h = harness({
    profileGet: () => new Promise(() => {}),
    setTimeout: (fn) => setTimeout(fn, 8)
  });
  await h.login('uid-stall', {}, null);
  assert.equal(h.context.currentUsername, 'uid-stall');
  assert.equal(h.context.DuduAuth.isReady(), false);
  assert.match(h.elements['account-status-btn'].textContent, /Lỗi hồ sơ/);
  assert.match(h.elements['auth-status-message'].textContent, /Quá thời gian/);
});

test('V56.5 missing Firestore profiles restore only each owner\'s legacy V55 local backup', async () => {
  const storage = new Map([
    ['profile_reader-a', JSON.stringify({username:'reader-a',name:'A Backup',currency:120})],
    ['profile_reader-b', JSON.stringify({username:'reader-b',name:'B Backup',currency:65})]
  ]);
  const h = harness({ storage });
  await h.login('reader-a', {}, null);
  assert.equal(h.context.userProfile.name, 'reader-a', 'Google display name remains authoritative');
  assert.equal(h.context.userProfile.currency, 120);
  await h.login('reader-b', {}, null);
  assert.equal(h.context.currentUsername,'reader-b');
  assert.equal(h.context.userProfile.currency,65);
  assert.equal(h.context.DuduAuth.isReady(),true);
  assert.equal(h.context.chatHistories.old,undefined);
});

test('V56.5 rejected backup from another UID cannot replace the current profile', async () => {
  const storage = new Map([
    ['profile_reader-b', JSON.stringify({username:'reader-a',currency:999999})]
  ]);
  const h = harness({ storage });
  await h.login('reader-b', {}, null);
  assert.equal(h.context.currentUsername,'reader-b');
  assert.notEqual(h.context.userProfile.currency,999999,
    'Rejected other-user backup must not inject private balances');
  assert.equal(h.context.DuduAuth.isReady(),true);
});

test('V56.5 delayed Firebase profile response from account A cannot override account B', async () => {
  let releaseA;
  const pendingA = new Promise(resolve => { releaseA=resolve; });
  const h = harness({profileGet:(_record,uid)=>uid==='reader-a'
    ? pendingA : Promise.resolve({exists:true,data:()=>({name:'B Name',currency:5})})});
  const loginA = h.login('reader-a', {}, null);
  await Promise.resolve();
  await h.login('reader-b', {}, null);
  releaseA({exists:true,data:()=>({name:'Old A',currency:900})});
  await loginA;
  assert.equal(h.context.currentUsername,'reader-b');
  assert.equal(h.context.userProfile.name,'B Name');
  assert.equal(h.context.userProfile.currency,5);
  assert.equal(h.context.DuduAuth.isReady(),true);
});

test('V56.5 two-account login errors explain credentials without auto-linking accounts', () => {
  const h=harness();
  h.context.DuduAuth.showStatus();
  // Guard the wording in code; never convert an auth collision into a merge.
  assert.match(src,/auth\/account-exists-with-different-credential/);
  assert.match(src,/không tự gộp tài khoản/);
  assert.match(src,/auth\/email-already-in-use/);
  assert.equal(typeof h.context.DuduAuth.google,'function');
});

test('V56.6 diagnose uses only authenticated Firestore GET, never writes or leaks ID tokens', async () => {
  const requests = [];
  const h=harness({ fetch: async (url, options) => {
    requests.push({url, options});
    return {status:403};
  }});
  await h.login('reader-a', {}, null);
  await h.context.DuduAuth.diagnoseFirestore();
  assert.equal(requests.length,1);
  assert.match(requests[0].url,/\/documents\/profiles_v2\/reader-a$/);
  assert.equal(requests[0].options.method,'GET');
  assert.equal(requests[0].options.headers.Authorization,'Bearer mock-firebase-id-token');
  assert.match(h.elements['auth-status-message'].textContent,/HTTP 403/);
  assert.doesNotMatch(h.elements['auth-status-message'].textContent,/mock-firebase-id-token/);
  assert.equal(h.elements['auth-diagnose-firestore-btn'].disabled,false);
});

test('V56.6 REST 200 differentiates Firestore SDK connection from Rules failure',async () => {
  const h=harness({fetch:async () => ({status:200})});
  await h.login('reader-a',{},null);
  await h.context.DuduAuth.diagnoseFirestore();
  assert.match(h.elements['auth-status-message'].textContent,/HTTP 200.*Rules đọc đang cho phép/);
});

test('V56.6 REST 404 identifies missing profile without creating user data',async () => {
  const h=harness({fetch:async () => ({status:404})});
  await h.login('reader-b',{},null);
  await h.context.DuduAuth.diagnoseFirestore();
  assert.match(h.elements['auth-status-message'].textContent,/HTTP 404.*không thấy tài liệu/);
});

test('V56.7 recovers original profile when Firestore SDK stalls but REST succeeds',async()=>{
 const requests=[];
 const h=harness({
  enableFallback:true,
  setTimeout:(fn)=>setTimeout(fn,8),
  profileGet:()=>new Promise(()=>{}),
  fetch:async(url,options)=>{
   requests.push({url,options});
   return {status:200,json:async()=>({name:'projects/truyendienvl/databases/(default)/documents/profiles_v2/reader-a',
    fields:{name:{stringValue:'Reader A'},currency:{integerValue:'312'},
     storyStates:{mapValue:{fields:{story1:{mapValue:{fields:{chapter:{integerValue:'6'}}}}}}}
    }})};
  }
 });
 await h.login('reader-a',{},null);
 assert.equal(h.context.DuduAuth.isReady(),true);
 assert.equal(h.context.currentUsername,'reader-a');
 assert.equal(h.context.userProfile.name,'Reader A');
 assert.equal(h.context.userProfile.currency,312);
 assert.equal(h.context.userProfile.storyStates.story1.chapter,6);
 assert.equal(requests.length,1);
 assert.equal(requests[0].options.method,'GET');
});

test('V56.7 authenticated REST denial does not grant profile or author rights',async()=>{
 const h=harness({
  enableFallback:true,
  setTimeout:(fn)=>setTimeout(fn,8),
  profileGet:()=>new Promise(()=>{}),
  fetch:async()=>({status:403})
 });
 await h.login('reader-a',{admin:true},null);
 assert.equal(h.context.DuduAuth.isReady(),false);
 assert.equal(h.context.DuduAuth.isAdmin(),false);
 assert.match(h.elements['auth-status-message'].textContent,/Firestore từ chối/);
});

test('V56.7 slow REST response from A never overrides signed-in account B',async()=>{
 let releaseA;
 const slowA=new Promise(resolve=>{releaseA=resolve;});
 let signalStart;
 const started=new Promise(resolve=>{signalStart=resolve;});
 const h=harness({
  enableFallback:true,
  setTimeout:(fn)=>setTimeout(fn,18),
  profileGet:(_record,uid)=>uid==='reader-a'?new Promise(()=>{}):
    Promise.resolve({exists:true,data:()=>({name:'Account B',currency:4})}),
  fetch:async()=>{
   signalStart();
   await slowA;
   return {status:200,json:async()=>({
     name:'projects/truyendienvl/databases/(default)/documents/profiles_v2/reader-a',
     fields:{name:{stringValue:'Account A'},currency:{integerValue:'900'}}
   })};
  }
 });
 const a=h.login('reader-a',{},null);
 await started;
 await h.login('reader-b',{},null);
 releaseA();
 await a;
 assert.equal(h.context.currentUsername,'reader-b');
 assert.equal(h.context.userProfile.name,'Account B');
 assert.equal(h.context.userProfile.currency,4);
 assert.equal(h.context.DuduAuth.isReady(),true);
});

test('R1.1 reader is held at invite entry, then redeems once and loads existing profile',async()=>{
 let approved=false,redeemed=0;
 const access=[];
 const h=harness({
  approvalGate:true,invitationGate:true,
  approvalHelper:{check:async()=>approved?
   {approved:true,status:'approved'}:{approved:false,status:'invite-required'}},
  inviteHelper:{redeem:async({code})=>{
   assert.equal(code,'DUDU-BBBBBBBB-BBBBBBBB');redeemed++;approved=true;
  }},
  onEpub:allowed=>access.push(allowed)
 });
 await h.login('reader-existing',{}, {name:'Truyện cũ',currency:95,storyStates:{saved:{}}});
 assert.equal(h.context.DuduAuth.isReady(),false);
 assert.equal(h.elements['auth-invite-redeem-r11'].hidden,false);
 assert.equal(h.context.userProfile.currency,undefined);
 h.elements['auth-invite-code-r11'].value='DUDU-BBBBBBBB-BBBBBBBB';
 await h.context.DuduAuth.redeemInvite();
 assert.equal(redeemed,1);
 assert.equal(h.context.DuduAuth.isReady(),true);
 assert.equal(h.context.userProfile.currency,95);
 assert.ok(h.context.userProfile.storyStates.saved);
 assert.equal(access.at(-1),true);
 await h.logout();
 assert.equal(access.at(-1),false);
});

test('R1.1 invitation UI remains inactive when either release switch is off',async()=>{
 const h=harness({approvalGate:false,invitationGate:true});
 await h.login('reader-existing',{}, {name:'Reader',currency:7});
 assert.equal(h.context.DuduAuth.isReady(),true);
 assert.notEqual(h.elements['auth-invite-redeem-r11']?.hidden,false);
 assert.notEqual(h.elements['auth-invite-owner-r11']?.hidden,false);
});

// Timing instrumentation must remain active in the isolated VM.
test('auth and profile telemetry remain numeric without granting profile roles',async()=>{
 const h=harness();await h.login('timing-reader',{}, {name:'Reader',role:'admin'});
 const m=h.context.DuduCatalogPerfMeasurements;
 for(const key of ['auth_ready_ms','profile_ready_ms','permissions_ready_ms'])assert(Number.isFinite(m[key])&&m[key]>=0,key);
 assert.equal(h.context.DuduAuth.isAdmin(),false);
 assert(!Object.hasOwn(m,'token'));
});
test('catalog privacy follows confirmed UID transitions and approval decisions',async()=>{
 let decision={approved:true};
 const h=harness({approvalGate:true,approvalHelper:{check:async()=>decision}});
 const removed=[];h.context.duduForgetReaderCatalogUid=uid=>removed.push(uid);
 await h.login('reader-a',{},{name:'A'});
 decision={approved:false,status:'awaiting-access'};
 await h.login('reader-a',{},{name:'A'});
 assert.deepEqual(removed,[]);
 decision={approved:false,status:'revoked'};
 await h.login('reader-a',{},{name:'A'});
 assert.deepEqual(removed,['reader-a']);
 decision={approved:true};
 await h.login('reader-b',{},{name:'B'});
 await h.logout();
 assert.deepEqual(removed,['reader-a','reader-a','reader-b']);
});
