const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

let products = [];
let cart = [];
let category = 'all';
let lang = 'ar';

const API = 'https://xkkshdbanqcnjejxgpjn.supabase.co/functions/v1/public-cafe-api';
const categories = [
  ['all', 'الكل', 'All'], ['summer', 'مشروبات الصيف', 'Summer'],
  ['hot', 'مشروبات ساخنة', 'Hot drinks'], ['cold', 'مشروبات باردة', 'Cold drinks'],
  ['gillers', 'جيلرز', 'Gillers'], ['iced-tea', 'الشاي المثلج', 'Iced tea'],
  ['frappe', 'فرابيه', 'Frappe'], ['cream', 'كريم', 'Cream'],
  ['yogurt', 'الزبادي', 'Yogurt'], ['smoothie', 'سموذي', 'Smoothies'],
  ['mojito', 'موهيتو', 'Mojito'], ['light', 'لايت', 'Light'],
  ['sandwich', 'ساندويتش', 'Sandwiches'], ['pastry', 'معجنات', 'Pastries'],
  ['cake', 'كيك', 'Cakes'],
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
  } catch {
    $('#menuStatus').textContent = tr('تعذر تحميل المنيو حالياً.', 'Could not load the menu.');
  }
}

function renderCategories() {
  const element = $('#categories');
  element.innerHTML = categories.map(([id, ar, en]) =>
    `<button class="category-btn ${id === category ? 'active' : ''}" data-cat="${id}">${tr(ar, en)}</button>`
  ).join('');
  element.querySelectorAll('button').forEach((button) => {
    button.addEventListener('click', () => {
      category = button.dataset.cat;
      renderCategories();
      renderProducts();
    });
  });
}

function renderProducts() {
  const query = $('#searchInput').value.trim().toLowerCase();
  const list = products.filter((product) => {
    const matchesCategory = category === 'all' || product.category === category;
    const matchesQuery = !query || product.nameAr.toLowerCase().includes(query) || product.nameEn.toLowerCase().includes(query);
    return product.active !== false && matchesCategory && matchesQuery;
  });

  $('#menuStatus').textContent = tr(`${list.length} منتج`, `${list.length} items`);
  $('#productGrid').innerHTML = list.map((product) => `
    <article class="product-card">
      <div class="product-image">${product.imageUrl ? `<img loading="lazy" src="${product.imageUrl}" alt="${product.nameAr}" onerror="this.style.display='none'">` : ''}</div>
      <div class="product-info">
        <div class="product-category">${lang === 'ar' ? product.categoryAr : product.categoryEn}</div>
        <h3>${lang === 'ar' ? product.nameAr : product.nameEn}</h3>
        ${product.sizes?.length ? `<select class="size-select" id="size-${product.id}">${product.sizes.map((size) => `<option value="${size.key}">${lang === 'ar' ? size.label : size.key.toUpperCase()} — ${money(size.price)}</option>`).join('')}</select>` : ''}
        <div class="product-bottom">
          <span class="product-price">${product.sizes?.length ? tr('يبدأ من ', 'From ') + money(product.sizes[0].price) : money(product.price)}</span>
          <button class="add-btn" data-add="${product.id}" aria-label="Add ${product.nameEn}">+</button>
        </div>
      </div>
    </article>`).join('') || `<p>${tr('ما لقينا نتائج. جرّب كلمة ثانية.', 'No results found.')}</p>`;

  $$('[data-add]').forEach((button) => button.addEventListener('click', () => addToCart(button.dataset.add)));
}

function addToCart(id) {
  const product = products.find((item) => item.id === id);
  if (!product) return;
  const selectedKey = $(`#size-${id}`)?.value || '';
  const selectedSize = product.sizes?.find((size) => size.key === selectedKey);
  const key = `${id}:${selectedKey}`;
  const existing = cart.find((item) => item.key === key);
  if (existing) existing.qty += 1;
  else cart.push({
    key, id, sizeKey: selectedKey, sizeLabel: selectedSize?.label || '',
    price: selectedSize?.price ?? product.price, qty: 1,
    nameAr: product.nameAr, nameEn: product.nameEn,
  });
  renderCart();
  toast(tr('انضاف للسلة', 'Added to cart'));
}

function renderCart() {
  const count = cart.reduce((sum, item) => sum + item.qty, 0);
  const total = cart.reduce((sum, item) => sum + item.qty * item.price, 0);
  $('#cartCount').textContent = count;
  $('#cartTotal').textContent = money(total);
  $('#cartItems').innerHTML = cart.length ? cart.map((item) => `
    <div class="cart-line">
      <div><h4>${lang === 'ar' ? item.nameAr : item.nameEn}</h4><small>${item.sizeLabel || ''} · ${money(item.price)}</small></div>
      <div class="qty-controls"><button data-minus="${item.key}">−</button><b>${item.qty}</b><button data-plus="${item.key}">+</button></div>
    </div>`).join('') : `<p style="color:#aaa;font-size:12px;text-align:center;padding:50px 0">${tr('سلتك فارغة حالياً', 'Your cart is empty')}</p>`;
  $$('[data-minus]').forEach((button) => button.addEventListener('click', () => changeQty(button.dataset.minus, -1)));
  $$('[data-plus]').forEach((button) => button.addEventListener('click', () => changeQty(button.dataset.plus, 1)));
}

function changeQty(key, amount) {
  const item = cart.find((entry) => entry.key === key);
  if (!item) return;
  item.qty += amount;
  if (item.qty <= 0) cart = cart.filter((entry) => entry.key !== key);
  renderCart();
}

function openCart() {
  $('#cartDrawer').classList.add('open');
  $('#drawerBackdrop').classList.add('show');
}
function closeCart() {
  $('#cartDrawer').classList.remove('open');
  $('#drawerBackdrop').classList.remove('show');
}
function modal(id, show) { $(`#${id}`).classList.toggle('show', show); }

$('#cartOpen').onclick = openCart;
$('#cartClose').onclick = closeCart;
$('#drawerBackdrop').onclick = closeCart;
$('#checkoutOpen').onclick = () => {
  if (!cart.length) return toast(tr('السلة فارغة', 'Cart is empty'));
  closeCart();
  modal('orderModal', true);
};
$('#reserveOpen').onclick = () => modal('reserveModal', true);
$('#trackOpen').onclick = () => { $('#trackResult').innerHTML = ''; modal('trackModal', true); };
$$('[data-close]').forEach((button) => button.addEventListener('click', () => modal(button.dataset.close, false)));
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
    items: cart.map((item) => ({ product_slug: `grinders-${item.id.replace('gr-', '')}`, variant_key: item.sizeKey, quantity: item.qty })),
  };
  const submit = event.submitter;
  if (submit) submit.disabled = true;
  try {
    const result = await sendJson(payload);
    cart = [];
    renderCart();
    modal('orderModal', false);
    event.target.reset();
    $('#addressField').classList.add('hidden');
    $('#tableField').classList.add('hidden');
    toast(tr(`وصل طلبك رقم ${result.order?.order_number ?? ''}`, `Order ${result.order?.order_number ?? ''} received`));
  } catch (error) {
    toast(error.message);
  } finally {
    if (submit) submit.disabled = false;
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
    $('#trackResult').innerHTML = `<div class="track-success"><small>${tr('تم استلام طلب الحجز. احتفظ بهذا الرقم لمتابعته:', 'Reservation received. Keep this reference to track it:')}</small><strong dir="ltr">${code}</strong><button type="button" class="text-link" id="copyReservationCode">${tr('نسخ الرقم', 'Copy reference')}</button></div>`;
    $('#copyReservationCode').onclick = async () => { try { await navigator.clipboard.writeText(code); toast(tr('تم نسخ الرقم', 'Reference copied')); } catch { toast(code); } };
    modal('trackModal', true);
  } catch (error) {
    toast(error.message);
  } finally {
    if (submit) submit.disabled = false;
  }
};


$('#trackForm').onsubmit = async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  const submit = event.submitter;
  if (submit) submit.disabled = true;
  $('#trackResult').innerHTML = `<p class="form-note">${tr('جارٍ البحث عن الحجز…', 'Looking up reservation…')}</p>`;
  try {
    const result = await sendJson({
      operation: 'lookup_reservation',
      reference_code: String(form.get('reference_code') || '').trim().toUpperCase(),
      customer_phone: form.get('phone'),
    });
    const r = result.reservation;
    const status = {
      pending: tr('قيد المراجعة', 'Pending review'),
      confirmed: tr('تم قبول الحجز', 'Confirmed'),
      rejected: tr('تم رفض الحجز', 'Rejected'),
      postponed: tr('تم تأجيل الحجز', 'Postponed'),
      completed: tr('مكتمل', 'Completed'),
      cancelled: tr('ملغي', 'Cancelled'),
    }[r.status] || r.status;
    const date = r.status === 'postponed' && r.rescheduled_date ? r.rescheduled_date : r.reservation_date;
    const time = r.status === 'postponed' && r.rescheduled_time ? String(r.rescheduled_time).slice(0,5) : String(r.reservation_time).slice(0,5);
    $('#trackResult').innerHTML = `<div class="track-card"><div class="track-status">${status}</div><p>${tr('موعد الحجز', 'Reservation date')}</p><strong dir="ltr">${date} · ${time}</strong><p>${tr('عدد الأشخاص', 'Guests')}: ${r.party_size}</p>${r.status === 'postponed' ? `<small>${tr('هذا هو الموعد البديل المقترح من الإدارة.', 'This is the alternative time suggested by the team.')}</small>` : ''}<small>${tr('رقم الحجز', 'Reference')}: <b dir="ltr">${r.reference_code}</b></small></div>`;
  } catch (error) {
    $('#trackResult').innerHTML = `<p class="track-error">${tr('لم نعثر على حجز بهذه البيانات. تأكد من الرقم المرجعي والهاتف.', 'No reservation found. Check your reference and phone number.')}</p>`;
  } finally { if (submit) submit.disabled = false; }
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
  renderProducts();
  renderCart();
};

$('#menuToggle').onclick = () => $('.nav').classList.toggle('open');
$$('.nav a').forEach((link) => link.addEventListener('click', () => $('.nav').classList.remove('open')));

load();
renderCart();
