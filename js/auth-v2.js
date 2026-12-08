/* DUDU Auth v2 — review-only branch. Firestore Rules must be deployed separately.
 * Does not claim that a client-side admin toggle is authorization.
 */
(function () {
  'use strict';
  let client = null;
  let ready = false;
  let admin = false;
  let generation = 0;
  let defaultProfile = null;
  let loginPending = false;
  let lastInviteCode = '';
  // AUTH-A1 ships inert until the matching Firestore Rules and existing UID
  // approvals have been reviewed and explicitly published by the owner.
  const approvalEnabled = () => !IS_SANDBOX_MODE &&
    window.DUDU_ACCOUNT_APPROVAL_V1_READY === true;
  const inviteEnabled = () => approvalEnabled() &&
    window.DUDU_ACCOUNT_INVITES_R11_READY === true;
  function syncEpubAccess(approved) {
    if (approvalEnabled()) window.duduSyncEpubAccessR11?.(approved);
  }

  function status(message) {
    const el = document.getElementById('auth-status-message');
    if (el) el.textContent = message || '';
  }
  function readableAuthError(error) {
    switch (error?.code) {
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
      case 'auth/invalid-login-credentials':
        return 'Email hoặc mật khẩu chưa đúng. Nếu bạn vừa tạo tài khoản bằng Email/Mật khẩu, hãy dùng mật khẩu Firebase đã đặt.';
      case 'auth/email-already-in-use':
        return 'Email này đã có tài khoản Firebase. Hãy chọn Đăng nhập thay vì Đăng ký; không tạo tài khoản mới.';
      case 'auth/account-exists-with-different-credential':
        return 'Email này đã đăng ký bằng phương thức khác. Hãy đăng nhập bằng phương thức cũ trước; không tự gộp tài khoản.';
      case 'auth/invalid-email':
        return 'Địa chỉ email chưa đúng định dạng.';
      case 'auth/user-disabled':
        return 'Tài khoản này đang bị vô hiệu hóa trên Firebase. Hãy kiểm tra trong Firebase Console.';
      case 'auth/popup-blocked':
        return 'Trình duyệt đang chặn cửa sổ Google. Hãy cho phép pop-up từ DUDU và thử lại.';
      case 'auth/popup-closed-by-user':
      case 'auth/cancelled-popup-request':
        return 'Cửa sổ đăng nhập Google đã đóng hoặc bị thay thế. Hãy thử lại một lần.';
      case 'auth/network-request-failed':
        return 'Không kết nối được máy chủ đăng nhập. Vui lòng kiểm tra mạng và thử lại.';
      case 'auth/too-many-requests':
        return 'Bạn đã thử quá nhiều lần. Vui lòng chờ một lúc rồi đăng nhập lại.';
      case 'auth/operation-not-allowed':
        return 'Phương thức đăng nhập này chưa được bật trong Firebase Console.';
      case 'auth/unauthorized-domain':
        return 'Tên miền này chưa được cho phép đăng nhập trong Firebase Authentication.';
      default:
        return 'Không thể đăng nhập: ' + (error?.code || 'Vui lòng kiểm tra cấu hình Firebase.');
    }
  }
  function fail(error) {
    console.warn('Firebase auth:', error);
    status(readableAuthError(error));
  }
  function setLoginBusy(pending) {
    loginPending = pending;
    ['auth-email-login-btn', 'auth-email-register-btn'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.disabled = pending;
    });
  }
  function showControls() {
    document.getElementById('auth-sandbox-controls').style.display = IS_SANDBOX_MODE ? 'block' : 'none';
    document.getElementById('auth-secure-controls').style.display = IS_SANDBOX_MODE ? 'none' : 'block';
    const policy = document.getElementById('auth-approval-policy-a1');
    if (policy) {
      policy.hidden = !approvalEnabled();
      if (approvalEnabled()) policy.textContent = inviteEnabled()
        ? 'Tạo tài khoản Firebase trước, sau đó nhập mã mời do chủ sở hữu cấp để mở EPUB và ứng dụng cá nhân.'
        : 'Đăng ký tạo danh tính Firebase trước. Chỉ sau khi chủ sở hữu duyệt mới mở hồ sơ, Xu và trò chơi.';
    }
  }
  function resetSession() {
    window.DuduProfileSaveC23?.reset?.();
    window.DuduCanonicalProfileP4A3A2?.reset();
    ready = false;
    admin = false;
    currentUsername = '';
    userProfile = JSON.parse(defaultProfile);
    window.DuduReadingJourneyG1?.clear(document);
    window.DuduTuTienIntegT0?.refreshSharedInventory?.();
    chatHistories = {};
    activeChatNovelId = null;
    lastInviteCode = '';
    for (const id of ['auth-invite-redeem-r11','auth-invite-owner-r11']) {
      const panel = document.getElementById(id);
      if (panel) panel.hidden = true;
    }
    const code = document.getElementById('auth-invite-code-r11');
    if (code) code.value = '';
    const output = document.getElementById('auth-invite-created-r11');
    if (output) output.textContent = '';
    const copy = document.getElementById('auth-invite-copy-r11');
    if (copy) copy.hidden = true;
    syncEpubAccess(false);
    const pending = document.getElementById('auth-approval-pending-a1');
    if (pending) pending.hidden = true;
    const ownerPanel = document.getElementById('auth-approval-owner-a1');
    if (ownerPanel) {
      ownerPanel.hidden = true;
      if (ownerPanel.dataset) delete ownerPanel.dataset.approvalMounted;
      ownerPanel.replaceChildren?.();
    }
  }
  function showRetry(show) {
    for (const id of ['auth-retry-profile-btn','auth-diagnose-firestore-btn']) {
      const el = document.getElementById(id);
      if (el) el.style.display = show ? 'block' : 'none';
    }
  }
  function firestoreProbeMessage(code) {
    switch (code) {
      case 200: return 'Firestore REST: HTTP 200 — tài khoản đọc được hồ sơ trên máy chủ. Rules đọc đang cho phép; cần kiểm tra kết nối Firestore SDK trong trình duyệt.';
      case 404: return 'Firestore REST: HTTP 404 — yêu cầu được xử lý nhưng không thấy tài liệu hồ sơ (hoặc sai đường dẫn database). Cần kiểm tra profiles_v2/{UID}, không tự tạo tài khoản khác.';
      case 401: return 'Firestore REST: HTTP 401 — token hoặc quyền xác thực của yêu cầu không hợp lệ.';
      case 403: return 'Firestore REST: HTTP 403 — yêu cầu bị từ chối. Cần đối chiếu Rules profiles_v2/{UID} và quyền API/project đang chạy.';
      case 429: return 'Firestore REST: HTTP 429 — máy chủ trả lỗi hạn mức. Không liên quan đến số lượng hai tài khoản.';
      default: return 'Firestore REST: HTTP '+code+' — cần kiểm tra phản hồi máy chủ và cấu hình Firestore.';
    }
  }
  // Read-only diagnostic using the same end-user ID token; never log or display
  // its value or the profile's contents. It cannot modify Security Rules.
  async function diagnoseFirestore() {
    const account = client?.currentUser;
    if (!account || IS_SANDBOX_MODE) {
      status('Cần đăng nhập Firebase trên bản chính thức trước khi chẩn đoán.');
      return;
    }
    const uid = account.uid, ticket = generation;
    const button = document.getElementById('auth-diagnose-firestore-btn');
    if (button) button.disabled = true;
    status('Đang kiểm tra đường truy cập Firestore (chỉ đọc)…');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const idToken = await withTimeout(account.getIdToken(), 'Firebase token');
      if (ticket !== generation || client.currentUser?.uid !== uid) return;
      const projectId = firebase.app?.()?.options?.projectId || 'truyendienvl';
      const endpoint = 'https://firestore.googleapis.com/v1/projects/'
        + encodeURIComponent(projectId) + '/databases/(default)/documents/profiles_v2/'
        + encodeURIComponent(uid);
      const response = await fetch(endpoint, {
        method:'GET', headers:{Authorization:'Bearer '+idToken},
        cache:'no-store', signal:controller.signal
      });
      if (ticket !== generation || client.currentUser?.uid !== uid) return;
      status(firestoreProbeMessage(response.status));
    } catch (error) {
      if (ticket !== generation || client.currentUser?.uid !== uid) return;
      status(error?.name==='AbortError'
        ? 'Firestore REST: hết 10 giây — đường truyền đến firestore.googleapis.com bị chặn, gián đoạn hoặc phản hồi quá chậm.'
        : error?.code==='profile/timeout'
          ? 'Không lấy được Firebase ID token để chẩn đoán. Kiểm tra kết nối Firebase Auth.'
          : 'Firestore REST không thể kết nối từ trình duyệt. Kiểm tra mạng, chặn quảng cáo, DNS, VPN và Developer Tools → Network.');
    } finally {
      clearTimeout(timer);
      if (button) button.disabled = false;
    }
  }
  function readableProfileError(error) {
    if (error?.code === 'permission-denied') {
      if(error?.stage==='Firestore profile create')
        return 'Firestore từ chối tạo hồ sơ riêng cho tài khoản này. Cần kiểm tra Rules profiles_v2/{UID} đang Published.';
      return 'Firestore từ chối đọc profiles_v2 của tài khoản. Cần kiểm tra Rules đang triển khai; không sửa quyền hay xóa dữ liệu.';
    }
    if (error?.code === 'profile/timeout') {
      if(error?.stage==='Firestore SDK + REST')
        return 'Cả kết nối Firestore SDK và REST đều chưa tải được hồ sơ. Kiểm tra mạng và thử tải lại; không cần đổi Rules nếu chẩn đoán REST báo HTTP 200.';
      return error?.stage === 'Firebase token'
        ? 'Quá thời gian xác minh token Firebase (15 giây). Bạn vẫn đăng nhập Google; thử tải lại hồ sơ.'
        : 'Quá thời gian đọc hồ sơ Firestore (15 giây). Bạn vẫn đăng nhập Google; thử tải lại hồ sơ.';
    }
    if (error?.code === 'unavailable' || error?.code === 'auth/network-request-failed') {
      return 'Firestore hoặc Firebase Auth hiện không khả dụng. Kiểm tra mạng rồi thử tải lại hồ sơ.';
    }
    return 'Không thể tải hồ sơ: ' + (error?.code || error?.message || 'lỗi chưa xác định') + '.';
  }
  function withTimeout(promise, label, durationMs=15000) {
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        const error = new Error(label + ' timed out');
        error.code = 'profile/timeout';
        error.stage = label;
        reject(error);
      }, durationMs);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
  }
  async function readProfileImpl(account) {
    // First try the regular Firestore SDK, including long polling configured
    // on startup; fall back only when its transport times out or is unavailable.
    try {
      return await withTimeout(
        firebase.firestore().collection('profiles_v2').doc(account.uid).get(),
        'Firestore profile', 5000);
    } catch (sdkError) {
      if(!['profile/timeout','unavailable','deadline-exceeded'].includes(sdkError?.code))
        throw sdkError;
      const helper=window.DuduFirestoreProfileFallbackV567;
      if(!helper?.read)throw sdkError;
      try {
        const projectId=firebase.app?.()?.options?.projectId||'truyendienvl';
        const result=await withTimeout(helper.read(account,projectId,fetch,10000),
          'Firestore REST', 12500);
        console.info('DUDU: Firestore profile loaded using authenticated REST fallback.');
        return result;
      } catch(restError) {
        // REST uses the same UID/token and deployed Rules. Distinguish
        // actual permission denial from an SDK transport timeout.
        if(['permission-denied','unauthenticated'].includes(restError?.code))
          throw restError;
        const combined=Object.assign(new Error('Firestore SDK and REST profile read failed'),
          {code:'profile/timeout',stage:'Firestore SDK + REST'});
        throw combined;
      }
    }
  }
  async function readProfile(account){
    const epoch=generation;
    const result=await readProfileImpl(account);
    if(epoch===generation&&client?.currentUser===account){
      window.DuduCatalogPerfMeasurements.profile_ready_ms=performance.now()-window.DuduCatalogPerfMeasurements.auth_ready_ms;
    }
    return result;
  }
  function newProfileData(account,profile){
    const obj=value=>value&&typeof value==='object'&&!Array.isArray(value)?value:{};
    const wallet=Number(profile.currency);
    return {
      username:account.uid,
      name:String(profile.name||account.displayName||account.email||'Độc giả').slice(0,140),
      title:String(profile.title||'Thực Thể Ký Tự').slice(0,140),
      level:Math.max(1,Math.floor(Number(profile.level)||1)),
      exp:Math.max(0,Math.floor(Number(profile.exp)||0)),
      currency:Number.isSafeInteger(wallet)&&wallet>=0?wallet:50,
      inventory:Array.isArray(profile.inventory)?profile.inventory:[],
      quests:Array.isArray(profile.quests)?profile.quests:[],
      lootedChapters:obj(profile.lootedChapters),
      readRewards:obj(profile.readRewards),
      dailyReadLog:obj(profile.dailyReadLog),
      collectedCharacters:obj(profile.collectedCharacters),
      storyStates:obj(profile.storyStates)
    };
  }
  function refreshSessionUI() {
    // A phone/widget render error must never invalidate Firebase authentication.
    for (const fn of [applyUserRole, renderHome, updatePhoneUI, updateActiveModelInfo]) {
      try { fn(); } catch (error) { console.warn('DUDU session UI:', error); }
    }
    // Notify consumers after ready/admin are updated; independent of approval feature flags.
    try { window.dispatchEvent(new Event('dudu-auth-state-changed')); } catch { /* UI notification must not change authentication. */ }
  }
  let catalogSessionUid = null;
  let profileError = '';
  async function applySession(account) {
    const ticket = ++generation;
    const catalogAuthStart=performance.now();
    window.DuduCatalogPerfMeasurements={auth_ready_ms:catalogAuthStart,profile_ready_ms:null,permissions_ready_ms:null};
    const departingUid=catalogSessionUid;
    catalogSessionUid=account?.uid||null;
    resetSession();
    if(departingUid&&departingUid!==catalogSessionUid)void window.duduForgetReaderCatalogUid?.(departingUid);
    profileError = '';
    showRetry(false);
    if (!account) {
      const btn = document.getElementById('account-status-btn');
      if (btn) btn.textContent = '👤 Khách · Đăng nhập';
      const prof = document.getElementById('profile-account-id');
      if (prof) prof.textContent = 'Khách (không đồng bộ)';
      refreshSessionUI();
      return;
    }

    // Firebase authentication is already confirmed at this point.
    // Display the authenticated identity immediately, instead of showing Guest
    // while waiting for a slow/blocked Firestore profile read.
    currentUsername = account.uid;
    userProfile.username = account.uid;
    userProfile.name = account.displayName || account.email || 'Độc giả';
    userProfile.role = 'reader';
    const label = account.displayName || account.email || 'Độc giả';
    const btn = document.getElementById('account-status-btn');
    const prof = document.getElementById('profile-account-id');
    if (btn) btn.textContent = '👤 ' + label + ' · Đang tải';
    if (prof) prof.textContent = 'Firebase UID: ' + account.uid.slice(0, 8) + '… (đang tải)';
    status('Đã xác thực Firebase. Đang tải hồ sơ người chơi…');
    refreshSessionUI();

    try {
      let token, snapshot;
      if (approvalEnabled()) {
        token = await withTimeout(account.getIdTokenResult(), 'Firebase token');
        if (ticket !== generation || client.currentUser?.uid !== account.uid) return;
        const helper = window.DuduAccountApprovalV1;
        if (!helper?.check) throw Error('Thiếu bộ kiểm tra duyệt tài khoản');
        // No profile read or profile bootstrap until server-backed approval.
        const decision = await withTimeout(helper.check({db:firebase.firestore(),
          auth:client,uid:account.uid,claims:token.claims,
          inviteOnly:inviteEnabled()}), 'Duyệt tài khoản');
        if (ticket !== generation || client.currentUser?.uid !== account.uid) return;
        if (!decision.approved) {
          if(['revoked','rejected'].includes(decision.status))void window.duduForgetReaderCatalogUid?.(account.uid);
          const descriptions = {
            pending:'Yêu cầu đã gửi. Đang chờ chủ sở hữu DUDU duyệt.',
            rejected:'Yêu cầu chưa được chấp thuận. Hãy liên hệ chủ sở hữu.',
            revoked:'Quyền chơi đã được chủ sở hữu thu hồi.',
            'awaiting-access':'Chưa có quyền vào game. Hãy liên hệ chủ sở hữu.',
            'invite-required':'Nhập mã mời của chủ sở hữu để mở EPUB và các ứng dụng cá nhân.'
          };
          profileError = descriptions[decision.status] || descriptions.pending;
          if (btn) btn.textContent = '👤 ' + label + ' · Chờ duyệt';
          if (prof) prof.textContent = 'Firebase UID: ' + account.uid.slice(0,8) + '… (chưa cấp quyền chơi)';
          const pendingPanel=document.getElementById('auth-approval-pending-a1');
          if (pendingPanel) {pendingPanel.hidden=false;pendingPanel.textContent=profileError;}
          const invitePanel=document.getElementById('auth-invite-redeem-r11');
          if (invitePanel) invitePanel.hidden=!(inviteEnabled() && decision.status==='invite-required');
          showRetry(true);
          refreshSessionUI();
          openAuthModal();
          status(profileError);
          return;
        }
        snapshot = await readProfile(account);
      } else {
        [token, snapshot] = await Promise.all([
          withTimeout(account.getIdTokenResult(), 'Firebase token'),
          readProfile(account)
        ]);
      }
      if (ticket !== generation || client.currentUser?.uid !== account.uid) return;

      let cloudData = snapshot.exists ? snapshot.data() : null;
      if (cloudData) userProfile = { ...JSON.parse(defaultProfile), ...cloudData };
      else {
        // V56.5: saveCurrentAccount() has always written profile_<UID>.
        // Check that exact owner-scoped backup first; retain the historical
        // V55 scoped key as a fallback without migrating or deleting either.
        const backup = localStorage.getItem('profile_' + account.uid)
          || localStorage.getItem(scopedLocalKey('profile'));
        if (backup) {
          try {
            const parsed = JSON.parse(backup);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)
              && (!parsed.username || parsed.username === account.uid)) {
              userProfile = { ...JSON.parse(defaultProfile), ...parsed };
            }
          } catch (err) { console.warn('Local profile backup unreadable', err); }
        }
      }
      userProfile.username = account.uid;
      userProfile.name = cloudData?.name || account.displayName || account.email || 'Độc giả';
      admin = token.claims?.admin === true;
      userProfile.role = admin ? 'admin' : 'reader'; // Never trust a cached profile for permissions.
      userProfile.storyStates ||= {};
      userProfile.collectedCharacters ||= {};
      if (!cloudData) {
        // Authentication alone is not a usable economy account: personal
        // transactions require profiles_v2/{UID} to exist on the server.
        // The transaction only creates when still absent; another tab's
        // existing wallet/inventory always wins over a device backup.
        const saver=window.DuduProfileSaveC23;
        if(typeof saver?.ensureNewProfile!=='function')
          throw Error('Chưa tải được bộ khởi tạo hồ sơ Firebase');
        let initialized;
        try {
          initialized=await withTimeout(saver.ensureNewProfile({
            uid:account.uid,db:firebase.firestore(),auth:client,
            data:newProfileData(account,userProfile),
            isCurrent:uid=>ticket===generation&&client.currentUser?.uid===uid
          }), 'Firestore profile create');
        } catch(error) {
          error.stage='Firestore profile create';
          throw error;
        }
        if (ticket !== generation || client.currentUser?.uid !== account.uid) return;
        cloudData=initialized.data;
        if (!initialized.created) {
          userProfile={...JSON.parse(defaultProfile),...cloudData};
          userProfile.username=account.uid;
          userProfile.name=cloudData.name||account.displayName||account.email||'Độc giả';
          userProfile.role=admin?'admin':'reader';
          userProfile.storyStates ||= {};
          userProfile.collectedCharacters ||= {};
        }
      }
      loadScopedInteractionState();
      // V56.8: restore per-UID reader position and built-in phone appearance
      // only after the authenticated profile is loaded. Legacy local bookmarks
      // are imported only when the corresponding cloud entry is absent.
      const migratedPersonal = typeof window.hydratePersonalSyncV568==='function'
        ? window.hydratePersonalSyncV568() : false;
      ready = true;
      window.DuduCatalogPerfMeasurements.permissions_ready_ms=performance.now()-catalogAuthStart;
      // The server document is the comparison baseline. Local defaults or
      // device backups are never authority to overwrite a newer profile.
      window.DuduProfileSaveC23?.begin?.(account.uid, cloudData);
      // C4 may display only a server-confirmed existing profile. A local
      // backup, SDK cache or just-created profile is not a confirmed read.
      const cultivationConfirmed=snapshot.exists===true&&(snapshot.source==='rest'||
        snapshot.metadata?.fromCache===false&&snapshot.metadata?.hasPendingWrites===false);
      window.DuduCanonicalProfileP4A3A2?.begin(account.uid,account,cultivationConfirmed?cloudData:null);
      profileError = '';
      if (btn) btn.textContent = '👤 ' + label;
      if (prof) prof.textContent = 'Firebase UID: ' + account.uid.slice(0, 8) + '…';
      showRetry(false);
      closeModals();
      syncEpubAccess(true);
      refreshSessionUI();
      if (approvalEnabled() && admin) {
        window.DuduAccountApprovalV1?.mountOwnerPanel?.({
          db:firebase.firestore(),auth:client,
          host:document.getElementById('auth-approval-owner-a1')
        });
        const inviteOwner=document.getElementById('auth-invite-owner-r11');
        if(inviteOwner)inviteOwner.hidden=!inviteEnabled();
      }
      if (migratedPersonal && typeof window.saveCurrentAccount==='function') {
        // Legacy profile backup remains available locally; remote preference
        // writes happen only via narrow authenticated field-mask requests.
        window.saveCurrentAccount();
      }
      if (typeof window.v569FlushMigrations==='function')
        window.v569FlushMigrations();
    } catch (error) {
      if (ticket !== generation || client.currentUser?.uid !== account.uid) return;
      // Authentication succeeded, but the profile could not be read.
      // Keep the authenticated identity and deny edits/cloud profile writes
      // until the server-side check succeeds; do NOT present this as Guest.
      ready = false;
      admin = false;
      userProfile.role = 'reader';
      profileError = 'Đã đăng nhập Firebase (' + label + '), nhưng ' + readableProfileError(error);
      if (btn) btn.textContent = '👤 ' + label + ' · Lỗi hồ sơ';
      if (prof) prof.textContent = 'Firebase UID: ' + account.uid.slice(0, 8) + '… (chưa đồng bộ)';
      console.warn('DUDU Firebase profile loading:', error);
      refreshSessionUI();
      openAuthModal();
      status(profileError);
      showRetry(true);
    }
  }
  function retry() {
    if (client?.currentUser) return applySession(client.currentUser);
    status('Chưa có tài khoản Firebase đăng nhập.');
  }
  function init() {
    if (IS_SANDBOX_MODE || client) return;
    defaultProfile = JSON.stringify(userProfile);
    client = firebase.auth();
    showControls();
    const message = document.getElementById('auth-status-message');
    if (message && !document.getElementById('auth-retry-profile-btn')) {
      const button = document.createElement('button');
      button.type = 'button';
      button.id = 'auth-retry-profile-btn';
      button.className = 'btn';
      button.textContent = '↻ Thử tải lại hồ sơ Firebase';
      button.style.cssText = 'display:none;width:100%;margin:6px 0;';
      button.addEventListener('click', retry);
      message.insertAdjacentElement('afterend', button);
    }
    if (message && !document.getElementById('auth-diagnose-firestore-btn')) {
      const button = document.createElement('button');
      button.type = 'button';
      button.id = 'auth-diagnose-firestore-btn';
      button.className = 'btn';
      button.textContent = '🔎 Chẩn đoán Firestore (chỉ đọc)';
      button.style.cssText = 'display:none;width:100%;margin:6px 0;';
      button.addEventListener('click', diagnoseFirestore);
      const retryButton = document.getElementById('auth-retry-profile-btn');
      (retryButton || message).insertAdjacentElement('afterend', button);
    }
    client.onAuthStateChanged(applySession, fail);
  }
  async function google() {
    if (!client) return;
    try {
      await client.signInWithPopup(new firebase.auth.GoogleAuthProvider());
    } catch (error) {
      if (error.code === 'auth/popup-blocked') {
        try { await client.signInWithRedirect(new firebase.auth.GoogleAuthProvider()); }
        catch (redirectError) { fail(redirectError); }
      } else if (error.code !== 'auth/popup-closed-by-user') fail(error);
    }
  }
  async function email(register) {
    if (!client) {
      status('Firebase Authentication chưa khởi tạo. Hãy tải lại trang và thử lại.');
      return;
    }
    if (loginPending) return;
    const emailInput = document.getElementById('auth-email');
    const passwordInput = document.getElementById('auth-password');
    const address = emailInput.value.trim();
    const password = passwordInput.value;
    // Private browsing usually has no saved credentials/autofill.
    if (!address) {
      status('Bạn chưa nhập email. Trong cửa sổ ẩn danh, Chrome thường không tự điền tài khoản.');
      emailInput.focus();
      return;
    }
    if (!password) {
      status('Bạn chưa nhập mật khẩu Firebase. Đây là mật khẩu bạn đã tự đặt khi tạo người dùng.');
      passwordInput.focus();
      return;
    }
    if (password.length < 6) {
      status('Mật khẩu phải có ít nhất 6 ký tự.');
      passwordInput.focus();
      return;
    }
    setLoginBusy(true);
    status(register ? 'Đang tạo tài khoản Firebase…' : 'Đang xác thực email và mật khẩu…');
    try {
      if (register) await client.createUserWithEmailAndPassword(address, password);
      else await client.signInWithEmailAndPassword(address, password);
      // onAuthStateChanged loads the profile; completion of signIn alone
      // does not prove that the profile is synced with Firestore.
      if (!ready && !profileError) status(register && approvalEnabled()
        ? (inviteEnabled()
          ? 'Đã tạo đăng nhập Firebase. Hãy nhập mã mời để kích hoạt DUDU.'
          : 'Đã tạo đăng nhập Firebase. Đang gửi yêu cầu chờ chủ sở hữu duyệt…')
        : 'Đã xác thực. Đang tải hồ sơ người chơi…');
      passwordInput.value = '';
    } catch (error) {
      fail(error);
    } finally {
      setLoginBusy(false);
    }
  }
  async function signout() {
    if (!client) return;
    try { await client.signOut(); } catch (error) { fail(error); }
  }
  async function createInvite() {
    if(!inviteEnabled()||!ready||!admin||!client?.currentUser)return;
    const button=document.getElementById('auth-invite-create-r11');
    if(button)button.disabled=true;
    try {
      const result=await window.DuduAccountInviteR11.create({db:firebase.firestore(),auth:client});
      lastInviteCode=result.code;
      const output=document.getElementById('auth-invite-created-r11');
      if(output)output.textContent=result.code;
      const copy=document.getElementById('auth-invite-copy-r11');
      if(copy)copy.hidden=false;
      status('Mã mời đã tạo. Sao chép và gửi riêng cho người bạn muốn cấp quyền.');
    } catch(error) {
      status('Chưa tạo được mã: '+(error?.code||'Kiểm tra Rules R1.1 và quyền admin.'));
    } finally {if(button)button.disabled=false;}
  }
  async function copyInvite() {
    if(!lastInviteCode||!inviteEnabled()||!admin)return;
    try {await navigator.clipboard.writeText(lastInviteCode);status('Đã sao chép mã mời.');}
    catch(_){status('Hãy chọn và sao chép mã mời đang hiển thị.');}
  }
  async function redeemInvite() {
    if(!inviteEnabled()||ready||!client?.currentUser)return;
    const input=document.getElementById('auth-invite-code-r11');
    const button=document.getElementById('auth-invite-redeem-btn-r11');
    if(button)button.disabled=true;
    try {
      await window.DuduAccountInviteR11.redeem({db:firebase.firestore(),auth:client,
        code:input?.value});
      if(input)input.value='';
      status('Mã mời hợp lệ. Đang tải hồ sơ DUDU của bạn…');
      await applySession(client.currentUser);
    } catch(error) {
      status(error?.code==='invalid-code-format'
        ? 'Mã mời chưa đúng định dạng DUDU-XXXXXXXX-XXXXXXXX.'
        : 'Mã không tồn tại, đã dùng, hết hạn hoặc tài khoản đã có quyền. Hãy kiểm tra với chủ sở hữu.');
    } finally {if(button)button.disabled=false;}
  }
  function showStatus() {
    showControls();
    const account = client?.currentUser;
    status(!account
      ? 'Nhập email và mật khẩu Firebase bạn đã tạo. Chế độ ẩn danh thường không tự điền mật khẩu.'
      : profileError || (ready
        ? 'Đã đăng nhập Firebase: ' + (account.email || account.displayName || 'Firebase')
        : 'Đã xác thực Firebase. Đang tải hồ sơ người chơi…'));
    showRetry(!!account && !!profileError);
  }
  function canAuthor() {
    return !!client?.currentUser && ready && admin;
  }
  window.DuduAuth = {
    init, google, email, signout, showStatus, retry, diagnoseFirestore,
    createInvite, copyInvite, redeemInvite,
    isReady: () => ready && !!client?.currentUser,
    isAdmin: canAuthor,
    uid: () => client?.currentUser?.uid || null
  };
})();
