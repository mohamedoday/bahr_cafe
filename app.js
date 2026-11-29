const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

let products = [];
const CART_STORAGE_KEY = 'bahr:cart:v2';
let cart = loadSavedCart();
function loadSavedCart() {
  try {
    const saved = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) || '[]');
    return Array.isArray(saved) ? saved.filter((x) => x && typeof x.id === 'string' && Number.isInteger(x.qty) && x.qty > 0 && Number.isFinite(x.price)) : [];
  } catch { return []; }
}
function persistCart() {
  try { localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart)); } catch { /* storage may be unavailable */ }
}
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>\"']/g, (char) => ({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',"'":'&#39;'}[char]));
}
let category = null;
let lang = 'ar';

const API = 'https://xkkshdbanqcnjejxgpjn.supabase.co/functions/v1/public-cafe-api';
let activeTracking = null;
let trackingPoller = null;
const TRACK_POLL_MS = 20000;

const PUSH_API = 'https://xkkshdbanqcnjejxgpjn.supabase.co/functions/v1/push-api';
const PUSH_ANON_KEY = 'sb_publishable_uFDQ2w3mrNqtUvlqPV3ZPA_ILiu6wnJ';

function pushBase64ToBytes(value) {
  const padding = '='.repeat((4 - value.length % 4) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

async function enablePushForCurrentTracking() {
  if (!activeTracking) {
    throw new Error(tr('ابحث عن طلبك أو حجزك أولاً، ثم فعّل الإشعارات.', 'Look up your order or reservation first, then enable notifications.'));
  }
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    throw new Error(tr('هذا المتصفح لا يدعم إشعارات الويب.', 'This browser does not support web push.'));
  }

  let permission = Notification.permission;
  if (permission === 'default') permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error(tr('لم يتم منح إذن الإشعارات.', 'Notification permission was not granted.'));
  }

  const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  await navigator.serviceWorker.ready;

  const keyResponse = await fetch(PUSH_API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: PUSH_ANON_KEY },
    body: JSON.stringify({ operation: 'public_key' }),
  });
  const keyData = await keyResponse.json().catch(() => ({}));
  if (!keyResponse.ok || !keyData.public_key) {
    throw new Error(keyData.error || tr('تعذر جلب مفتاح الإشعارات.', 'Could not retrieve the push public key.'));
  }

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: pushBase64ToBytes(keyData.public_key),
    });
  }

  const target = activeTracking.type === 'order'
    ? { type: 'order', order_number: Number(activeTracking.number) }
    : { type: 'reservation', reference_code: activeTracking.code };

  const response = await fetch(PUSH_API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: PUSH_ANON_KEY },
    body: JSON.stringify({
      operation: 'subscribe',
      target,
      subscription: subscription.toJSON(),
      customer_phone: activeTracking.phone,
    }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || tr('تعذر تسجيل هذا الجهاز للإشعارات.', 'Could not register this device for notifications.'));
  }
  return data;
}

const statusLabels = {pending:['قيد المراجعة','Under review'],confirmed:['تم التأكيد','Confirmed'],preparing:['قيد التحضير','Being prepared'],ready:['جاهز للاستلام','Ready for pickup'],out_for_delivery:['خرج للتوصيل','Out for delivery'],completed:['مكتمل','Completed'],cancelled:['ملغي','Cancelled'],rejected:['مرفوض','Declined'],postponed:['مؤجل','Postponed']};
function statusText(status){const pair=statusLabels[status];return pair?tr(pair[0],pair[1]):String(status||'');}
function notifyStatusChange(kind,status){const message=kind==='order'?tr('تغيّرت حالة طلبك إلى: ','Your order status changed to: '):tr('تغيّرت حالة حجزك إلى: ','Your reservation status changed to: ');toast(message+statusText(status));if('Notification'in window&&Notification.permission==='granted'){try{new Notification('BAHR Coffee House',{body:message+statusText(status),icon:'/brand.svg',tag:'bahr-status-'+kind});}catch{}}}
function switchTrackingTab(type){const order=type==='order';document.querySelectorAll('[data-track-tab]').forEach(b=>{const active=b.dataset.trackTab===type;b.classList.toggle('active',active);b.setAttribute('aria-selected',String(active));});$('#orderTrackForm').classList.toggle('hidden',!order);$('#orderTrackResult').classList.toggle('hidden',!order);$('#trackForm').classList.toggle('hidden',order);$('#trackResult').classList.toggle('hidden',order);}
function startTrackingPolling(){if(trackingPoller)clearInterval(trackingPoller);trackingPoller=setInterval(()=>{if(!activeTracking)return;if(activeTracking.type==='order')lookupOrder(activeTracking.number,activeTracking.phone,{silent:true});else lookupReservation(activeTracking.code,activeTracking.phone,{silent:true});},TRACK_POLL_MS);}
function resumeLastTracking(){const type=localStorage.getItem('bahr:lastTrackingType');if(type==='reservation'){try{const r=JSON.parse(localStorage.getItem('bahr:lastReservation')||sessionStorage.getItem('bahr:lastReservation')||'null');if(r?.reference_code&&r?.customer_phone){switchTrackingTab('reservation');lookupReservation(r.reference_code,r.customer_phone,{silent:true});return;}}catch{}}try{const o=JSON.parse(localStorage.getItem('bahr:lastOrder')||'null');if(o?.order_number&&o?.customer_phone){switchTrackingTab('order');lookupOrder(o.order_number,o.customer_phone,{silent:true});return;}}catch{}try{const r=JSON.parse(localStorage.getItem('bahr:lastReservation')||sessionStorage.getItem('bahr:lastReservation')||'null');if(r?.reference_code&&r?.customer_phone){switchTrackingTab('reservation');lookupReservation(r.reference_code,r.customer_phone,{silent:true});}}catch{}}

function openTrackingFromNotification(){
  const params=new URLSearchParams(window.location.search);
  const type=params.get('bahr_track');
  if(type!=='order'&&type!=='reservation')return false;
  const number=params.get('number')||'';
  const code=(params.get('code')||'').toUpperCase();
  history.replaceState(null,'',window.location.pathname+window.location.hash);
  modal('trackModal',true);
  if(type==='order'){
    switchTrackingTab('order');
    let saved=null;try{saved=JSON.parse(localStorage.getItem('bahr:lastOrder')||'null')}catch{}
    if(saved&&String(saved.order_number)===String(number)&&saved.customer_phone){
      $('#orderTrackForm').classList.add('hidden');
      lookupOrder(saved.order_number,saved.customer_phone);
    }else{
      $('#orderTrackForm').classList.remove('hidden');
      $('#orderTrackResult').innerHTML='';
      $('#orderTrackForm').elements.order_number.value=number;
      $('#orderTrackForm').elements.phone.focus();
    }
  }else{
    switchTrackingTab('reservation');
    let saved=null;try{saved=JSON.parse(localStorage.getItem('bahr:lastReservation')||sessionStorage.getItem('bahr:lastReservation')||'null')}catch{}
    if(saved&&String(saved.reference_code).toUpperCase()===code&&saved.customer_phone){
      $('#trackForm').classList.add('hidden');
      lookupReservation(saved.reference_code,saved.customer_phone);
    }else{
      $('#trackForm').classList.remove('hidden');
      $('#trackResult').innerHTML='';
      $('#trackForm').elements.reference_code.value=code;
      $('#trackForm').elements.phone.focus();
    }
  }
  return true;
}

const categories = [
 ['summer','مشروبات الصيف','Summer drinks','انتعاش يرافق يومك'],
 ['hot','مشروبات ساخنة','Hot drinks','دفء كل رشفة'],
 ['cold','مشروبات باردة','Cold drinks','برودة بمزاج مختلف'],
 ['gillers','جيلرز','Gillers','خلطات بحر الخاصة'],
 ['iced-tea','الشاي المثلج','Iced tea','شاي بلمسة منعشة'],
 ['frappe','فرابيه','Frappe','قوام غني ومذاق ناعم'],
 ['cream','كريم','Cream','اختيارات كريمية'],
 ['yogurt','الزبادي','Yogurt','مزيج خفيف ومنعش'],
 ['smoothie','سموذي','Smoothies','فاكهة بطابع حيوي'],
 ['mojito','موهيتو','Mojito','انتعاش بطبقات'],
 ['light','لايت','Light','خيارات أخف'],
 ['sandwich','ساندويتش','Sandwiches','لقمة على مزاجك'],
 ['pastry','معجنات','Pastries','مخبوزات مختارة'],
 ['cake','كيك','Cakes','حلاوة اللحظة'],
];

const tr = (ar, en) => lang === 'ar' ? ar : en;
const money = (value) => `${Number(value || 0).toLocaleString('en-US')} د.ع`;

function toast(message) {
  const element = $('#toast');
  element.textContent = message;
  element.classList.add('show');
  window.setTimeout(() => element.classList.remove('show'), 2800);
}

async function load() {
  try {
    const response = await fetch('/menu.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error('Menu request failed');
    products = await response.json();
    $('#menuStatus').textContent = tr(`تم تحميل ${products.length} منتجاً`, `${products.length} products loaded`);
    renderCategories();
    renderProducts();
    const validIds = new Set(products.map((item) => item.id));
    cart = cart.filter((item) => validIds.has(item.id));
    persistCart();
    renderCart();
  } catch {
    $('#menuStatus').textContent = tr('تعذر تحميل المنيو حالياً.', 'Could not load the menu.');
  }
}

function renderCategories() {
 const element = $('#categories');
 const available = categories.filter(([id]) => products.some(p => p.active !== false && p.category === id));
 element.innerHTML = available.map(([id, ar, en, tagline], index) => {
  const count = products.filter(p => p.active !== false && p.category === id).length;
  return `<button class="category-launch" type="button" data-open-category="${id}" style="--category-order:${index}">
   <span class="category-launch-index">${String(index+1).padStart(2,'0')}</span><span class="category-launch-orbit"></span>
   <span class="category-launch-copy"><small>BAHR COLLECTION</small><strong>${tr(ar,en)}</strong><em>${tr(tagline,en)}</em></span>
   <span class="category-launch-meta"><b>${String(count).padStart(2,'0')}</b><small>${tr('اختيار','ITEMS')}</small></span><span class="category-launch-arrow">↗</span>
  </button>`;
 }).join('');
 $('#menuStatus').textContent = tr('اختار التصنيف اللي يناسبك حتى تشوف طلباته.','Choose a collection to explore its items.');
}
function openCategory(id) {
 const selected = categories.find(([key]) => key === id);
 if (!selected) return;
 category = id;
 const index = categories.findIndex(([key]) => key === id) + 1;
 $('#categoryStageIndex').textContent = String(index).padStart(2,'0')+' / '+String(categories.length).padStart(2,'0');
 $('#categoryStageTitle').textContent = tr(selected[1],selected[2]);
 $('#categoryStageDescription').textContent = tr(selected[3],selected[2]);
 $('#categoryStage').classList.add('is-open');
 $('#categoryStage').setAttribute('aria-hidden','false');
 document.body.classList.add('category-stage-open');
 $('#searchInput').value = '';
 renderProducts();
 $('#categoryClose').focus();
}
function closeCategory() {
 $('#categoryStage').classList.remove('is-open');
 $('#categoryStage').setAttribute('aria-hidden','true');
 document.body.classList.remove('category-stage-open');
 category = null;
 $('#searchInput').value = '';
 $('#productGrid').innerHTML = '';
}

function renderProducts() {
  if (!category || !$('#categoryStage').classList.contains('is-open')) return;
  const query = $('#searchInput').value.trim().toLowerCase();
  const list = products.filter((product) => {
    const matchesCategory = product.category === category;
    const matchesQuery = !query || product.nameAr.toLowerCase().includes(query) || product.nameEn.toLowerCase().includes(query);
    return product.active !== false && matchesCategory && matchesQuery;
  });

  $('#stageMenuStatus').textContent = tr(`${list.length} منتج`, `${list.length} items`);
  $('#categoryStageCount').textContent = tr(`${list.length} اختيار متاح`, `${list.length} ITEMS`);
  $('#productGrid').innerHTML = list.map((product) => `
    <article class="product-card" data-product-card="${escapeHtml(product.id)}">
      <div class="product-image">${product.imageUrl ? `<img loading="lazy" decoding="async" src="${escapeHtml(product.imageUrl)}" alt="${escapeHtml(product.nameAr)}" onerror="this.onerror=null;this.src='/images/item-01.webp';this.classList.add('image-fallback')">` : ''}</div>
      <div class="product-info">
        <div class="product-category">${escapeHtml(lang === 'ar' ? product.categoryAr : product.categoryEn)}</div>
        <h3>${escapeHtml(lang === 'ar' ? product.nameAr : product.nameEn)}</h3>
        ${product.sizes?.length ? `<select class="size-select" data-size-for="${escapeHtml(product.id)}" aria-label="${tr('اختر الحجم','Choose size')}">${product.sizes.map((size) => `<option value="${escapeHtml(size.key)}">${escapeHtml(lang === 'ar' ? size.label : size.key.toUpperCase())} — ${money(size.price)}</option>`).join('')}</select>` : ''}
        <div class="product-bottom">
          <span class="product-price" data-price-for="${escapeHtml(product.id)}">${product.sizes?.length ? tr('يبدأ من ', 'From ') + money(product.sizes[0].price) : money(product.price)}</span>
          <button class="add-btn" type="button" data-add="${escapeHtml(product.id)}" aria-label="${tr('أضف للسلة','Add to cart')}">+</button>
        </div>
      </div>
    </article>`).join('') || `<p>${tr('ما لقينا نتائج. جرّب كلمة ثانية.', 'No results found.')}</p>`;
}

function addToCart(id) {
  const product = products.find((item) => item.id === id);
  if (!product) return toast(tr('هذا المنتج غير متاح حالياً', 'This item is unavailable'));
  const selectedKey = $(`[data-size-for="${CSS.escape(id)}"]`)?.value || '';
  const selectedSize = product.sizes?.find((size) => size.key === selectedKey);
  if (product.sizes?.length && !selectedSize) return toast(tr('اختار حجم المنتج أولاً', 'Choose a size first'));
  const key = `${id}:${selectedKey || 'default'}`;
  const productCard = $(`[data-product-card="${CSS.escape(id)}"]`);
  const sourceImage = productCard?.querySelector('.product-image img') || $('#detailContent img');
  animateProductToCart(sourceImage, product.imageUrl || sourceImage?.currentSrc || sourceImage?.src || '');
  const existing = cart.find((item) => item.key === key);
  if (existing) existing.qty = Math.min(50, existing.qty + 1);
  else cart.push({
    key, id, sourceId: Number(product.sourceId ?? String(id).replace(/^gr-/, '')), sizeKey: selectedKey, sizeLabel: selectedSize?.label || '',
    price: Number(selectedSize?.price ?? product.price), qty: 1,
    nameAr: product.nameAr, nameEn: product.nameEn, imageUrl: product.imageUrl || ''
  });
  persistCart();
  renderCart();
  const card = productCard;
  card?.classList.remove('cart-added');
  requestAnimationFrame(() => card?.classList.add('cart-added'));
  toast(tr('انضاف للسلة ✓', 'Added to your cart ✓'));
}

function animateProductToCart(sourceImage, imageUrl = '') {
  const target = $('#cartOpen');
  if (!target || !sourceImage || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    target?.classList.remove('cart-arrival');
    if (target) requestAnimationFrame(() => target.classList.add('cart-arrival'));
    return;
  }

  const from = sourceImage.getBoundingClientRect();
  const to = target.getBoundingClientRect();
  if (!from.width || !from.height || !to.width || !to.height) return;

  const flyer = document.createElement('div');
  flyer.className = 'bahr-cart-flight';
  const image = document.createElement('img');
  image.src = imageUrl || sourceImage.currentSrc || sourceImage.src;
  image.alt = '';
  flyer.appendChild(image);
  Object.assign(flyer.style, {
    position: 'fixed', left: `${from.left}px`, top: `${from.top}px`,
    width: `${Math.min(from.width, 180)}px`, height: `${Math.min(from.height, 180)}px`,
    zIndex: '2147483000', pointerEvents: 'none', borderRadius: '18px',
    overflow: 'hidden', boxShadow: '0 18px 55px rgba(0,0,0,.38)',
    border: '1px solid rgba(214,177,112,.72)', transformOrigin: 'center center'
  });
  Object.assign(image.style, { width: '100%', height: '100%', objectFit: 'cover', display: 'block' });
  document.body.appendChild(flyer);

  const startX = from.left + from.width / 2;
  const startY = from.top + from.height / 2;
  const endX = to.left + to.width / 2;
  const endY = to.top + to.height / 2;
  const dx = endX - startX;
  const dy = endY - startY;
  const scale = Math.max(.12, Math.min(.25, Math.min(to.width, to.height) / Math.max(from.width, from.height)));

  const animation = flyer.animate([
    { transform: 'translate3d(0,0,0) scale(1) rotate(0deg)', opacity: 1, filter: 'brightness(1)' },
    { transform: `translate3d(${dx * .42}px,${dy * .18 - 70}px,0) scale(.72) rotate(-8deg)`, opacity: 1, filter: 'brightness(1.25)' , offset: .38 },
    { transform: `translate3d(${dx}px,${dy}px,0) scale(${scale}) rotate(12deg)`, opacity: .18, filter: 'brightness(1.8)' }
  ], { duration: 720, easing: 'cubic-bezier(.16,.82,.22,1)', fill: 'forwards' });

  animation.onfinish = () => {
    flyer.remove();
    target.classList.remove('cart-arrival');
    void target.offsetWidth;
    target.classList.add('cart-arrival');
    window.setTimeout(() => target.classList.remove('cart-arrival'), 650);
  };
  animation.oncancel = () => flyer.remove();
}

function renderCart() {
  const count = cart.reduce((sum, item) => sum + item.qty, 0);
  const total = cart.reduce((sum, item) => sum + item.qty * item.price, 0);
  $('#cartCount').textContent = count;
  $('#cartTotal').textContent = money(total);
  $('#cartItems').innerHTML = cart.length ? cart.map((item) => `
    <article class="cart-line" data-cart-line="${escapeHtml(item.key)}">
      <div class="cart-line-main">
        ${item.imageUrl ? `<img class="cart-thumb" src="${escapeHtml(item.imageUrl)}" alt="" loading="lazy">` : ''}
        <div class="cart-line-copy"><h4>${escapeHtml(lang === 'ar' ? item.nameAr : item.nameEn)}</h4><small>${escapeHtml(item.sizeLabel || tr('الحجم الافتراضي','Regular'))} · ${money(item.price)}</small><b class="cart-line-total">${money(item.qty * item.price)}</b></div>
      </div>
      <div class="cart-line-actions"><div class="qty-controls"><button type="button" data-cart-action="minus" data-cart-key="${escapeHtml(item.key)}" aria-label="${tr('تقليل الكمية','Decrease quantity')}">−</button><b>${item.qty}</b><button type="button" data-cart-action="plus" data-cart-key="${escapeHtml(item.key)}" aria-label="${tr('زيادة الكمية','Increase quantity')}">+</button></div><button type="button" class="cart-remove" data-cart-action="remove" data-cart-key="${escapeHtml(item.key)}">${tr('حذف','Remove')}</button></div>
    </article>`).join('') : `<div class="cart-empty"><span class="cart-empty-icon">B.</span><h4>${tr('سلتك تنتظر اختيارك','Your cart is waiting')}</h4><p>${tr('أضف مشروبك المفضل وراح يظهر هنا.','Add your favourites and they will appear here.')}</p><button type="button" class="text-link" id="cartBrowse">${tr('تصفح المنيو','Explore the menu')} ↗</button></div>`;
  $('#checkoutOpen').disabled = !cart.length;
  $('#checkoutOpen').classList.toggle('is-disabled', !cart.length);
}

function changeQty(key, amount) {
  const item = cart.find((entry) => entry.key === key);
  if (!item) return;
  item.qty = Math.max(0, Math.min(50, item.qty + amount));
  if (!item.qty) cart = cart.filter((entry) => entry.key !== key);
  persistCart();
  renderCart();
}

// Delegated handlers survive every menu/cart re-render and avoid duplicate listeners.
document.addEventListener('click', (event) => {
  const categoryButton = event.target.closest('[data-open-category]');
  if (categoryButton) { openCategory(categoryButton.dataset.openCategory); return; }
  if (event.target.closest('#categoryClose,[data-category-close]')) { closeCategory(); return; }
  const add = event.target.closest('[data-add]');
  if (add) { addToCart(add.dataset.add); return; }
  const action = event.target.closest('[data-cart-action]');
  if (action) {
    const key = action.dataset.cartKey;
    if (action.dataset.cartAction === 'plus') changeQty(key, 1);
    if (action.dataset.cartAction === 'minus') changeQty(key, -1);
    if (action.dataset.cartAction === 'remove') { cart = cart.filter((item) => item.key !== key); persistCart(); renderCart(); }
    return;
  }
  if (event.target.closest('#cartBrowse')) { closeCart(); $('#menu').scrollIntoView({behavior:'smooth'}); }
});

document.addEventListener('change', (event) => {
  const select = event.target.closest('[data-size-for]');
  if (!select) return;
  const product = products.find((item) => item.id === select.dataset.sizeFor);
  const size = product?.sizes?.find((item) => item.key === select.value);
  const price = $(`[data-price-for="${CSS.escape(select.dataset.sizeFor)}"]`);
  if (size && price) price.textContent = money(size.price);
});

function openCart() {
  renderCart();
  $('#cartDrawer').classList.add('open');
  $('#drawerBackdrop').classList.add('show');
  document.body.classList.add('cart-open');
  $('#cartClose').focus();
}
function closeCart() {
  $('#cartDrawer').classList.remove('open');
  $('#drawerBackdrop').classList.remove('show');
  document.body.classList.remove('cart-open');
}
function modal(id, show) { $(`#${id}`).classList.toggle('show', show); }

$('#cartOpen').onclick = openCart;
$('#cartClose').onclick = closeCart;
$('#drawerBackdrop').onclick = closeCart;
$('#checkoutOpen').onclick = () => {
  if (!cart.length) return toast(tr('سلتك فارغة — أضف منتجاً أولاً', 'Your cart is empty — add an item first'));
  closeCart();
  const summary = $('#orderSummary');
  if (summary) summary.innerHTML = `<div class="order-summary-head"><b>${tr('ملخص طلبك','Your order summary')}</b><strong>${money(cart.reduce((sum,item)=>sum+item.qty*item.price,0))}</strong></div>` + cart.map(item => `<div class="order-summary-line"><span>${escapeHtml(lang==='ar'?item.nameAr:item.nameEn)} × ${item.qty} ${item.sizeLabel?`· ${escapeHtml(item.sizeLabel)}`:''}</span><b>${money(item.qty*item.price)}</b></div>`).join('');
  modal('orderModal', true);
};
$('#reserveOpen').onclick = () => modal('reserveModal', true);
$('#reserveTop').onclick = () => modal('reserveModal', true);
document.addEventListener('keydown', event => { if (event.key === 'Escape' && $('#categoryStage').classList.contains('is-open')) closeCategory(); });
$('#trackOpen').onclick = () => {
  modal('trackModal', true); switchTrackingTab('reservation');
  const saved=sessionStorage.getItem('bahr:lastReservation');
  if(saved){try{const booking=JSON.parse(saved);$('#trackForm').classList.add('hidden');lookupReservation(booking.reference_code,booking.customer_phone);return;}catch{sessionStorage.removeItem('bahr:lastReservation');}}
  $('#trackForm').classList.remove('hidden');$('#trackResult').innerHTML='';
};
$('#trackOrderOpen').onclick = () => {
  modal('trackModal',true);switchTrackingTab('order');
  const saved=localStorage.getItem('bahr:lastOrder');
  if(saved){try{const order=JSON.parse(saved);$('#orderTrackForm').classList.add('hidden');lookupOrder(order.order_number,order.customer_phone);return;}catch{localStorage.removeItem('bahr:lastOrder');}}
  $('#orderTrackForm').classList.remove('hidden');$('#orderTrackResult').innerHTML='';
};
document.querySelectorAll('[data-track-tab]').forEach(button=>button.addEventListener('click',()=>{
  const type=button.dataset.trackTab;switchTrackingTab(type);
  if(type==='order'){try{const o=JSON.parse(localStorage.getItem('bahr:lastOrder')||'null');if(o?.order_number){$('#orderTrackForm').classList.add('hidden');lookupOrder(o.order_number,o.customer_phone);}}catch{}}
  else{try{const r=JSON.parse(sessionStorage.getItem('bahr:lastReservation')||'null');if(r?.reference_code){$('#trackForm').classList.add('hidden');lookupReservation(r.reference_code,r.customer_phone);}}catch{}}
}));
$('#enableStatusNotifications').onclick = async () => {
  const button = $('#enableStatusNotifications');
  if (button) button.disabled = true;
  try {
    await enablePushForCurrentTracking();
    toast(tr('تم تفعيل إشعارات هذا الطلب/الحجز على الجهاز ✓', 'Push notifications enabled for this tracking item ✓'));
  } catch (error) {
    console.error('BAHR push subscription:', error);
    toast(error.message || tr('تعذر تفعيل الإشعارات.', 'Could not enable notifications.'));
  } finally {
    if (button) button.disabled = false;
  }
};
$$('[data-close]').forEach((button) => button.addEventListener('click', () => { modal(button.dataset.close, false); if (button.dataset.close === 'trackModal') { $('#trackForm').classList.remove('hidden'); $('#trackResult').innerHTML = ''; $('#orderTrackForm').classList.remove('hidden'); $('#orderTrackResult').innerHTML=''; } }));
$$('.modal').forEach((element) => element.addEventListener('click', (event) => {
  if (event.target === element) element.classList.remove('show');
}));

$('#orderType').onchange = (event) => {
  $('#addressField').classList.toggle('hidden', event.target.value !== 'delivery');
  $('#tableField').classList.toggle('hidden', event.target.value !== 'dine-in');
};
$('#searchInput').addEventListener('input', renderProducts);

async function sendJson(payload) {
  const response = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'apikey': 'sb_publishable_uFDQ2w3mrNqtUvlqPV3ZPA_ILiu6wnJ' },
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || tr('تعذر إكمال العملية.', 'Request failed.'));
  return data;
}

$('#orderForm').onsubmit = async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  const fulfillment = form.get('type') === 'dine-in' ? 'dine_in' : form.get('type');
  const table = String(form.get('table') || '').trim();
  const notes = [String(form.get('notes') || '').trim(), table ? `Table: ${table}` : ''].filter(Boolean).join(' | ');
  const payload = {
    operation: 'create_order',
    customer_name: form.get('customer'),
    customer_phone: form.get('phone'),
    fulfillment_type: fulfillment,
    delivery_address: form.get('address'),
    payment_method: form.get('payment') || 'cash',
    notes,
    items: cart.map((item) => { const product = products.find((p) => p.id === item.id); const sourceId = Number(product?.sourceId ?? String(item.id).replace(/^gr-/, '')); return { product_slug: `grinders-${sourceId}`, variant_key: ['s','m','l'].includes(String(item.sizeKey || '').toLowerCase()) ? String(item.sizeKey).toLowerCase() : '', quantity: item.qty }; }),
  };
  if (!payload.items.length || payload.items.some((item) => !/^grinders-\d+$/.test(item.product_slug) || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 50)) {
    toast(tr('تعذر التحقق من عناصر السلة. احذف المنتج وأضفه من جديد.', 'Cart item validation failed. Remove the item and add it again.'));
    return;
  }
  const submit = event.submitter;
  if (submit) { submit.disabled = true; submit.dataset.originalText = submit.textContent; submit.textContent = tr('جاري إرسال طلبك…','Sending your order…'); }
  try {
    const result = await sendJson(payload);
    cart = [];
    persistCart();
    renderCart();
    modal('orderModal', false);
    event.target.reset();
    $('#addressField').classList.add('hidden');
    $('#tableField').classList.add('hidden');
    const orderNo = result.order?.order_number ?? '';
    const customerPhone=String(form.get('phone')||'');
    localStorage.setItem('bahr:lastOrder',JSON.stringify({order_number:orderNo,customer_phone:customerPhone}));
    localStorage.setItem('bahr:lastTrackingType','order');
    toast(tr(`تم استلام طلبك بنجاح · رقم ${orderNo}`, `Your order is confirmed · #${orderNo}`));
    modal('trackModal',true);switchTrackingTab('order');$('#orderTrackForm').classList.add('hidden');lookupOrder(orderNo,customerPhone);
  } catch (error) {
    toast(error.message);
  } finally {
    if (submit) { submit.disabled = false; submit.textContent = submit.dataset.originalText || tr('إرسال الطلب','Place order'); }
  }
};

$('#reservationForm').onsubmit = async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  const submit = event.submitter;
  if (submit) submit.disabled = true;
  try {
    const result = await sendJson({
      operation: 'create_reservation',
      customer_name: form.get('name'),
      customer_phone: form.get('phone'),
      reservation_date: form.get('date'),
      reservation_time: form.get('time'),
      party_size: Number(form.get('guests')),
      notes: form.get('notes'),
    });
    modal('reserveModal', false);
    event.target.reset();
    const code = result.reservation?.reference_code || '';
    const phone = String(form.get('phone') || '');
    sessionStorage.setItem('bahr:lastReservation', JSON.stringify({ reference_code: code, customer_phone: phone }));
    localStorage.setItem('bahr:lastReservation', JSON.stringify({ reference_code: code, customer_phone: phone }));
    localStorage.setItem('bahr:lastTrackingType','reservation');
    modal('trackModal', true);
    switchTrackingTab('reservation');
    $('#trackForm').classList.add('hidden');
    $('#trackResult').innerHTML = `<div class="track-success"><span class="booking-check">✓</span><small>${tr('وصلنا طلب حجزك بنجاح. ما تحتاج تحفظ رقم أو تعبيه مرة ثانية.', 'Your reservation request is in. No need to copy or re-enter anything.')}</small><strong>${tr('حجزك قيد المراجعة', 'Your booking is under review')}</strong><p>${tr('راح تگدر تتابع حالته من نفس الزر بالموقع.', 'Use the same tracking button on this device to check its status.')}</p><button type="button" class="btn btn-gold full" id="showMyReservation">${tr('عرض حالة حجزي', 'View my reservation')}</button></div>`;
    $('#showMyReservation').onclick = () => lookupReservation(code, phone);
  } catch (error) {
    toast(error.message);
  } finally {
    if (submit) submit.disabled = false;
  }
};


async function lookupReservation(referenceCode, phone, options={}) {
  if(!options.silent){$('#trackForm').classList.add('hidden');$('#trackResult').innerHTML=`<p class="form-note">${tr('لحظة، نجيب حالة حجزك…','Checking your reservation…')}</p>`;}
  try {
    const result = await sendJson({ operation: 'lookup_reservation', reference_code: String(referenceCode || '').trim().toUpperCase(), customer_phone: phone });
    const r = result.reservation;
    const code=String(referenceCode||'').trim().toUpperCase();
    const previous=activeTracking?.type==='reservation'&&activeTracking.code===code?activeTracking.status:null;
    activeTracking={type:'reservation',code,phone,status:r.status};
    localStorage.setItem('bahr:lastReservation',JSON.stringify({reference_code:code,customer_phone:phone}));
    localStorage.setItem('bahr:lastTrackingType','reservation');
    if(previous&&previous!==r.status)notifyStatusChange('reservation',r.status);
    const status = statusText(r.status);
    const date = r.status === 'postponed' && r.rescheduled_date ? r.rescheduled_date : r.reservation_date;
    const time = r.status === 'postponed' && r.rescheduled_time ? String(r.rescheduled_time).slice(0,5) : String(r.reservation_time).slice(0,5);
    $('#trackResult').innerHTML = `<div class="track-card"><span class="booking-check">✓</span><div class="track-status">${status}</div><p>${tr('موعد الحجز', 'Reservation date')}</p><strong dir="ltr">${date} · ${time}</strong><p>${tr('عدد الأشخاص', 'Guests')}: ${r.party_size}</p>${r.status === 'postponed' ? `<small>${tr('هذا الموعد البديل المقترح من الإدارة.', 'This is the alternative time suggested by our team.')}</small>` : ''}<small>${tr('رقم الحجز', 'Booking reference')}: <b dir="ltr">${r.reference_code}</b></small><small>${tr('آخر تحديث','Last update')}: ${escapeHtml(new Date(r.updated_at||r.created_at).toLocaleString(lang==='ar'?'ar-IQ':'en-GB'))}</small><button type="button" class="text-link" id="refreshMyReservation">${tr('تحديث الحالة', 'Refresh status')} ↻</button></div>`;
    $('#refreshMyReservation').onclick = () => lookupReservation(referenceCode, phone);
    startTrackingPolling();
  } catch (error) {
    if(!options.silent){$('#trackForm').classList.remove('hidden');$('#trackResult').innerHTML=`<p class="track-error">${tr('ما قدرنا نجيب الحجز. تأكد من بياناتك وجرب مرة ثانية.','Could not find the booking. Check your details and try again.')}</p>`;}
  }
}


async function lookupOrder(orderNumber,phone,options={}) {
  if(!options.silent){$('#orderTrackForm').classList.add('hidden');$('#orderTrackResult').innerHTML=`<p class="form-note">${tr('لحظة، نجيب حالة طلبك…','Checking your order…')}</p>`;}
  try {
    const result=await sendJson({operation:'lookup_order',order_number:String(orderNumber||'').trim(),customer_phone:phone});
    const o=result.order;
    const number=String(orderNumber);
    const previous=activeTracking?.type==='order'&&activeTracking.number===number?activeTracking.status:null;
    activeTracking={type:'order',number,phone,status:o.order_status};
    localStorage.setItem('bahr:lastOrder',JSON.stringify({order_number:number,customer_phone:phone}));
    localStorage.setItem('bahr:lastTrackingType','order');
    if(previous&&previous!==o.order_status)notifyStatusChange('order',o.order_status);
    const updated=new Date(o.updated_at||o.created_at).toLocaleString(lang==='ar'?'ar-IQ':'en-GB');
    $('#orderTrackResult').innerHTML=`<div class="track-card"><span class="booking-check">✓</span><div class="track-status">${statusText(o.order_status)}</div><p>${tr('رقم الطلب','Order number')}</p><strong dir="ltr">#${escapeHtml(o.order_number)}</strong><p>${tr('الإجمالي','Total')}: ${money(o.total)}</p><p>${tr('نوع الطلب','Order type')}: ${({dine_in:tr('داخل الكافيه','Dine in'),pickup:tr('استلام','Pickup'),delivery:tr('توصيل','Delivery')})[o.fulfillment_type]||''}</p><small>${tr('آخر تحديث','Last update')}: ${escapeHtml(updated)}</small><button type="button" class="text-link" id="refreshMyOrder">${tr('تحديث الحالة','Refresh status')} ↻</button></div>`;
    $('#refreshMyOrder').onclick=()=>lookupOrder(number,phone);
    startTrackingPolling();
  } catch(error) {
    if(!options.silent){$('#orderTrackForm').classList.remove('hidden');$('#orderTrackResult').innerHTML=`<p class="track-error">${tr('ما قدرنا نلقى الطلب. تأكد من رقم الطلب ورقم الهاتف.','Order not found. Check the order number and phone.')}</p>`;}
  }
}
$('#orderTrackForm').onsubmit=async(event)=>{event.preventDefault();const form=new FormData(event.target);const submit=event.submitter;if(submit)submit.disabled=true;await lookupOrder(form.get('order_number'),form.get('phone'));if(submit)submit.disabled=false;};

$('#trackForm').onsubmit = async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  const submit = event.submitter;
  if (submit) submit.disabled = true;
  await lookupReservation(form.get('reference_code'), form.get('phone'));
  if (submit) submit.disabled = false;
};

$('#langBtn').onclick = () => {
  lang = lang === 'ar' ? 'en' : 'ar';
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.body.classList.toggle('ltr', lang === 'en');
  $('#langBtn').textContent = lang === 'ar' ? 'EN' : 'عربي';
  $$('[data-ar][data-en]').forEach((element) => { element.innerHTML = element.dataset[lang]; });
  $('#searchInput').placeholder = tr('ابحث عن مشروب أو طبق...', 'Search drinks or food...');
  renderCategories();
  if (category) {
    const selected = categories.find(([key]) => key === category);
    if (selected) {
      $('#categoryStageTitle').textContent = tr(selected[1], selected[2]);
      $('#categoryStageDescription').textContent = tr(selected[3], selected[2]);
    }
  }
  renderProducts();
  renderCart();
};

$('#menuToggle').onclick = () => $('.nav').classList.toggle('open');
$$('.nav a').forEach((link) => link.addEventListener('click', () => $('.nav').classList.remove('open')));


/* BAHR cinematic add-to-cart arrival */
(function installCartFlightStyles() {
  if (document.getElementById('bahrCartFlightStyles')) return;
  const style = document.createElement('style');
  style.id = 'bahrCartFlightStyles';
  style.textContent = `
    #cartOpen { transform-origin:center; will-change:transform,filter; }
    #cartOpen.cart-arrival { animation:bahrCartArrival .62s cubic-bezier(.2,.85,.25,1); }
    @keyframes bahrCartArrival {
      0% { transform:scale(1); filter:drop-shadow(0 0 0 rgba(218,181,116,0)); }
      38% { transform:scale(1.24) rotate(-7deg); filter:drop-shadow(0 0 13px rgba(218,181,116,.95)); }
      68% { transform:scale(.92) rotate(4deg); }
      100% { transform:scale(1) rotate(0); filter:drop-shadow(0 0 0 rgba(218,181,116,0)); }
    }
    .bahr-cart-flight::after { content:''; position:absolute; inset:0; border-radius:inherit; background:linear-gradient(135deg,rgba(255,255,255,.28),transparent 48%,rgba(218,181,116,.2)); }
    @media (prefers-reduced-motion: reduce) { #cartOpen.cart-arrival { animation:none; } }
  `;
  document.head.appendChild(style);
})();

installBahrFlowMotion();
load();
renderCart();
if(!openTrackingFromNotification())resumeLastTracking();


/* BAHR FLOW™ — the house motion language */
function installBahrFlowMotion() {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.documentElement.classList.add('bahr-flow-ready');
  // Persistent BAHR FLOW scroll progress, independent from one-time reveal animations.
  if (!$('#flowProgress')) {
    const bar = document.createElement('div');
    bar.id = 'flowProgress';
    bar.setAttribute('aria-hidden', 'true');
    document.body.appendChild(bar);
  }
  const parallaxTargets = $$('.hero-art, .story-photo, .reservation-art, .visit');
  parallaxTargets.forEach((el) => el.classList.add('flow-parallax'));
  let flowTick = false;
  const updateFlow = () => {
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    document.documentElement.style.setProperty('--flow-progress', `${Math.min(1, window.scrollY / max) * 100}%`);
    if (!reduce) parallaxTargets.forEach((el) => {
      const rect = el.getBoundingClientRect();
      const distance = (rect.top + rect.height / 2 - window.innerHeight / 2) / Math.max(1, window.innerHeight);
      el.style.setProperty('--flow-scroll-y', `${Math.max(-12, Math.min(12, distance * -12))}px`);
    });
    flowTick = false;
  };
  window.addEventListener('scroll', () => {
    if (!flowTick) { requestAnimationFrame(updateFlow); flowTick = true; }
  }, { passive: true });
  updateFlow();
  if (reduce) return;

  const revealTargets = [
    ...$$('.hero-copy > *'), ...$$('.hero-art'), ...$$('.story-grid > *'),
    ...$$('.story-photo'), ...$$('.menu-heading > *'), ...$$('.menu-tools'),
    ...$$('.reservation-content > *'), ...$$('.reservation-art'),
    ...$$('.visit > *'), ...$$('.product-card')
  ];
  revealTargets.forEach((el, index) => {
    el.classList.add('flow-reveal');
    el.style.setProperty('--flow-delay', `${Math.min(index % 6, 5) * 75}ms`);
  });

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('flow-in');
      observer.unobserve(entry.target);
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -35px 0px' });
  revealTargets.forEach((el) => observer.observe(el));

  // Continuous ambient motion remains active throughout the entire page.
  $$('.story-photo, .reservation-art, .hero-art').forEach((el, i) => el.classList.add(i % 2 ? 'flow-drift-alt' : 'flow-drift'));
  // Soft pointer depth on desktop; disabled on touch screens.
  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    document.addEventListener('pointermove', (event) => {
      const art = $('.hero-art');
      if (!art || window.scrollY > window.innerHeight * 0.8) return;
      const rect = art.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width - 0.5;
      const y = (event.clientY - rect.top) / rect.height - 0.5;
      art.style.setProperty('--flow-x', `${x * 7}px`);
      art.style.setProperty('--flow-y', `${y * 7}px`);
    }, { passive: true });
  }

  // Newly rendered menu cards enter with the same motion language.
  const grid = $('#productGrid');
  if (grid) new MutationObserver(() => {
    grid.querySelectorAll('.product-card:not(.flow-reveal)').forEach((el, i) => {
      el.classList.add('flow-reveal');
      el.style.setProperty('--flow-delay', `${(i % 4) * 65}ms`);
      requestAnimationFrame(() => el.classList.add('flow-in'));
    });
  }).observe(grid, { childList: true });
}
