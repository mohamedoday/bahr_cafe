import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
const SUPABASE_URL='https://xkkshdbanqcnjejxgpjn.supabase.co';
const SUPABASE_KEY='sb_publishable_uFDQ2w3mrNqtUvlqPV3ZPA_ILiu6wnJ';
const db=createClient(SUPABASE_URL,SUPABASE_KEY);

const PUSH_API = 'https://xkkshdbanqcnjejxgpjn.supabase.co/functions/v1/push-api';

async function sendPushUpdate(operation, identity, status) {
  const { data: { session } } = await db.auth.getSession();

  if (!session?.access_token) {
    throw new Error('انتهت جلسة الإدارة');
  }

  const response = await fetch(PUSH_API, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${session.access_token}`
    },
    body: JSON.stringify({
      operation,
      ...identity,
      status
    })
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || 'فشل إرسال الإشعار');
  }

  return data;
}

const $=s=>document.querySelector(s); const money=n=>new Intl.NumberFormat('ar-IQ').format(Number(n||0))+' د.ع';
const labels={pending:'قيد الانتظار',confirmed:'مؤكد',preparing:'قيد التحضير',ready:'جاهز',out_for_delivery:'خرج للتوصيل',completed:'مكتمل',cancelled:'ملغي',rejected:'مرفوض',postponed:'مؤجل'};
let user=null,role=null,page='overview',cache={orders:[],reservations:[],products:[],categories:[],settings:[]};
function toast(t){const el=$('#toast');el.textContent=t;el.classList.add('show');setTimeout(()=>el.classList.remove('show'),2600)}
function fail(e){console.error(e);toast(e?.message||'حدث خطأ غير متوقع')}
function showLogin(){ $('#loginView').classList.remove('hidden');$('#appView').classList.add('hidden') }
function showApp(){ $('#loginView').classList.add('hidden');$('#appView').classList.remove('hidden');$('#userAvatar').textContent=(user?.email||'B')[0].toUpperCase(); }
async function verify(){const {data:{session}}=await db.auth.getSession();if(!session){showLogin();return}user=session.user;const {data,error}=await db.from('user_roles').select('role').eq('user_id',user.id).maybeSingle();if(error)throw error;if(!data||!['owner','manager','staff'].includes(data.role)){await db.auth.signOut();$('#loginError').textContent='هذا الحساب لا يمتلك صلاحية دخول لوحة الإدارة.';showLogin();return}role=data.role;document.querySelectorAll("[data-page='products'],[data-page='categories'],[data-page='settings']").forEach(el=>el.classList.toggle('hidden',!['owner','manager'].includes(role)));showApp();await loadPage('overview')}
$('#loginForm').addEventListener('submit',async e=>{e.preventDefault();$('#loginError').textContent='';const {error}=await db.auth.signInWithPassword({email:$('#email').value.trim(),password:$('#password').value});if(error){$('#loginError').textContent='تعذر تسجيل الدخول: '+error.message;return}try{await verify()}catch(err){fail(err)}});
$('#logoutBtn').onclick=async()=>{await db.auth.signOut();user=null;showLogin()};db.auth.onAuthStateChange((_event,session)=>{if(!session)showLogin()});
$('#nav').addEventListener('click',e=>{const b=e.target.closest('[data-page]');if(b)loadPage(b.dataset.page)});
function title(t){$('#pageTitle').textContent=t;document.querySelectorAll('.nav-item').forEach(b=>b.classList.toggle('active',b.dataset.page===page))}
async function loadPage(p){page=p;const titles={overview:'نظرة عامة',orders:'إدارة الطلبات',reservations:'إدارة الحجوزات',products:'إدارة المنتجات',categories:'التصنيفات',settings:'إعدادات الكافيه'};title(titles[p]);$('#pageContent').innerHTML='<div class="empty">جارٍ تحميل البيانات…</div>';try{if(p==='overview')await overview();if(p==='orders')await orders();if(p==='reservations')await reservations();if(p==='products')await products();if(p==='categories')await categories();if(p==='settings')await settings()}catch(e){$('#pageContent').innerHTML=`<div class="panel"><b>تعذر تحميل البيانات</b><p class="muted">${esc(e.message)}</p></div>`;fail(e)}}
async function get(table,cols='*',opts={}){let q=db.from(table).select(cols);if(opts.order)q=q.order(opts.order,{ascending:opts.ascending??false});if(opts.limit)q=q.limit(opts.limit);const {data,error}=await q;if(error)throw error;return data||[]}
function esc(v=''){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function pill(status){const cls=['completed','confirmed','paid','ready'].includes(status)?'green':['cancelled','rejected','failed'].includes(status)?'red':status==='preparing'||status==='out_for_delivery'?'blue':'';return `<span class="pill ${cls}">${esc(labels[status]||status)}</span>`}
async function overview(){const [o,r,pr,c]=await Promise.all([get('orders','*',{order:'created_at',limit:100}),get('reservations','*',{order:'created_at',limit:100}),get('products','id,is_available'),get('categories','id,is_active')]);cache.orders=o;cache.reservations=r;const today=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Baghdad'});const todays=o.filter(x=>x.created_at?.slice(0,10)===today);const revenue=o.filter(x=>x.order_status==='completed').reduce((a,x)=>a+Number(x.total),0);const pending=o.filter(x=>x.order_status==='pending').length;$('#orderBadge').textContent=pending||'';$('#pageContent').innerHTML=`<div class="stats"><div class="stat"><span>طلبات اليوم</span><strong>${todays.length}</strong></div><div class="stat"><span>طلبات تنتظر التأكيد</span><strong>${pending}</strong></div><div class="stat"><span>إجمالي المكتمل</span><strong>${money(revenue)}</strong></div><div class="stat"><span>المنتجات المتاحة</span><strong>${pr.filter(x=>x.is_available).length}/${pr.length}</strong></div></div><div class="section-head"><h3>أحدث الطلبات</h3><button class="small-btn" data-go="orders">عرض الكل ←</button></div>${orderTable(o.slice(0,8))}<div class="section-head"><h3>الحجوزات القادمة</h3><button class="small-btn" data-go="reservations">عرض الكل ←</button></div>${reservationTable(r.slice(0,6))}`;bindGo()}
function orderTable(rows){if(!rows.length)return '<div class="panel empty">لا توجد طلبات حتى الآن</div>';return `<div class="table-wrap"><table><thead><tr><th>رقم</th><th>العميل</th><th>النوع</th><th>الإجمالي</th><th>الحالة</th><th>التاريخ</th><th></th></tr></thead><tbody>${rows.map(x=>`<tr><td>#${x.order_number}</td><td>${esc(x.customer_name)}<small class="muted" style="display:block">${esc(x.customer_phone)}</small></td><td>${({dine_in:'داخل الكافيه',pickup:'استلام',delivery:'توصيل'})[x.fulfillment_type]||x.fulfillment_type}</td><td>${money(x.total)}</td><td>${pill(x.order_status)}</td><td>${new Date(x.created_at).toLocaleString('ar-IQ')}</td><td><button class="small-btn" data-order="${x.id}">التفاصيل</button></td></tr>`).join('')}</tbody></table></div>`}
function reservationTable(rows){if(!rows.length)return '<div class="panel empty">لا توجد حجوزات</div>';return `<div class="table-wrap"><table><thead><tr><th>الاسم</th><th>الهاتف</th><th>التاريخ</th><th>الوقت</th><th>الأشخاص</th><th>الحالة</th><th></th></tr></thead><tbody>${rows.map(x=>`<tr><td>${esc(x.customer_name)}</td><td>${esc(x.customer_phone)}</td><td>${esc(x.reservation_date)}</td><td>${String(x.reservation_time).slice(0,5)}</td><td>${x.party_size}</td><td>${pill(x.status)}</td><td><button class="small-btn" data-res="${x.id}">تحديث</button></td></tr>`).join('')}</tbody></table></div>`}
async function orders(){
 const rows=await get('orders','*',{order:'created_at'});
 cache.orders=rows;
 const groups=[
  ['new','جديدة',['pending']],
  ['active','مؤكدة وتجهيز',['confirmed','preparing']],
  ['ready','جاهزة / توصيل',['ready','out_for_delivery']],
  ['done','مكتملة',['completed']],
  ['cancelled','ملغاة',['cancelled']]
 ];
 const count=(statuses)=>rows.filter(x=>statuses.includes(x.order_status)).length;
 $('#orderBadge').textContent=count(['pending'])||'';
 $('#pageContent').innerHTML=`<div class="toolbar"><input id="orderSearch" placeholder="ابحث باسم العميل أو الهاتف أو رقم الطلب"></div>
 <div class="order-tabs" role="tablist" aria-label="تصنيفات الطلبات">${groups.map(([id,label,statuses],i)=>`<button type="button" class="order-tab ${i===0?'active':''}" role="tab" aria-selected="${i===0}" data-order-tab="${id}">${label}<span>${count(statuses)}</span></button>`).join('')}</div>
 <div id="orderRows">${orderTable(rows.filter(x=>groups[0][2].includes(x.order_status)))}</div>`;
 $('#orderSearch').oninput=()=>renderOrderTab();
 document.querySelectorAll('[data-order-tab]').forEach(b=>b.onclick=()=>{
   document.querySelectorAll('[data-order-tab]').forEach(x=>{x.classList.toggle('active',x===b);x.setAttribute('aria-selected',String(x===b))});
   renderOrderTab();
 });
 function renderOrderTab(){
  const active=document.querySelector('[data-order-tab].active')?.dataset.orderTab||'new';
  const group=groups.find(x=>x[0]===active)||groups[0];
  const q=$('#orderSearch').value.trim().toLowerCase();
  const filtered=cache.orders.filter(x=>group[2].includes(x.order_status)&&(`${x.customer_name} ${x.customer_phone} ${x.order_number}`).toLowerCase().includes(q));
  $('#orderRows').innerHTML=orderTable(filtered);
  bindOrderButtons();
 }
 bindOrderButtons();
}
function bindOrderButtons(){document.querySelectorAll('[data-order]').forEach(b=>b.onclick=()=>orderDetail(b.dataset.order))}

async function orderDetail(id) {
  try {
    const o = cache.orders.find(x => x.id === id);
    const items = await get('order_items', '*');
    const lines = items.filter(x => x.order_id === id);

    openModal(`الطلب #${o.order_number}`, `
      <div class="panel">
        <b>${esc(o.customer_name)}</b>
        <p>${esc(o.customer_phone)} · ${{dine_in:'داخل الكافيه',pickup:'استلام',delivery:'توصيل'}[o.fulfillment_type]}</p>
        ${o.delivery_address ? `<p>${esc(o.delivery_address)}</p>` : ''}
        ${o.notes ? `<p>ملاحظات: ${esc(o.notes)}</p>` : ''}
        <hr>
        ${lines.map(x => `<p>${esc(x.product_name_ar)} × ${x.quantity} <b style="float:left">${money(x.line_total)}</b></p>`).join('')}
        <h3>الإجمالي: ${money(o.total)}</h3>
      </div>
      <label>حالة الطلب
        <select id="orderStatus">
          ${['pending','confirmed','preparing','ready','out_for_delivery','completed','cancelled'].map(s =>
            `<option value="${s}" ${o.order_status === s ? 'selected' : ''}>${labels[s]}</option>`
          ).join('')}
        </select>
      </label>
      <div class="modal-actions">
        <button class="primary" id="saveOrder">حفظ الحالة</button>
      </div>
    `);

    $('#saveOrder').onclick = async () => {
      const nextStatus = $('#orderStatus').value;

      const { error } = await db.from('orders')
        .update({
          order_status: nextStatus,
          updated_at: new Date().toISOString()
        })
        .eq('id', id);

      if (error) throw error;

      closeModal();
      toast('تم تحديث الطلب');

      try {
        const result = await sendPushUpdate(
          'send_order_status',
          { order_number: o.order_number },
          nextStatus
        );

        if (!result.sent) {
          toast('تم تحديث الطلب، لكن لم يصل إشعار للزبون');
        }
      } catch (pushError) {
        console.warn('Push notification failed:', pushError);
        toast('تم تحديث الطلب، لكن تعذر إرسال الإشعار');
      }

      loadPage(page);
    };
  } catch (e) {
    fail(e);
  }
}
async function reservations(){const rows=await get('reservations','*',{order:'reservation_date'});cache.reservations=rows;$('#pageContent').innerHTML=`<div class="toolbar"><input id="resSearch" placeholder="بحث بالاسم أو الهاتف"><select id="resFilter"><option value="">كل الحالات</option>${['pending','confirmed','rejected','postponed','completed','cancelled'].map(s=>`<option value="${s}">${labels[s]}</option>`).join('')}</select></div><div id="resRows">${reservationTable(rows)}</div>`;$('#resSearch').oninput=filterReservations;$('#resFilter').onchange=filterReservations;bindReservationButtons()}
function filterReservations(){const q=$('#resSearch').value.toLowerCase(),s=$('#resFilter').value;const rows=cache.reservations.filter(x=>(!s||x.status===s)&&(`${x.customer_name} ${x.customer_phone}`).toLowerCase().includes(q));$('#resRows').innerHTML=reservationTable(rows);bindReservationButtons()}

function bindReservationButtons() {
  document.querySelectorAll('[data-res]').forEach(b => {
    b.onclick = () => {
      const x = cache.reservations.find(v => v.id === b.dataset.res);

      openModal('تحديث الحجز', `
        <div class="panel">
          <b>${esc(x.customer_name)}</b>
          <p>
            ${esc(x.customer_phone)} ·
            ${esc(x.reservation_date)} ·
            ${String(x.reservation_time).slice(0,5)} ·
            ${x.party_size} أشخاص
          </p>
          <p>رقم المتابعة:
            <b dir="ltr">${esc(x.reference_code || '—')}</b>
          </p>
          ${x.notes ? `<p>${esc(x.notes)}</p>` : ''}
        </div>

        <label>الحالة
          <select id="resStatus">
            ${['pending','confirmed','rejected','postponed','completed','cancelled'].map(s =>
              `<option value="${s}" ${x.status === s ? 'selected' : ''}>${labels[s]}</option>`
            ).join('')}
          </select>
        </label>

        <label>الموعد البديل عند التأجيل — التاريخ
          <input id="rescheduleDate" type="date"
            value="${esc(x.rescheduled_date || '')}">
        </label>

        <label>الموعد البديل عند التأجيل — الوقت
          <input id="rescheduleTime" type="time"
            value="${String(x.rescheduled_time || '').slice(0,5)}">
        </label>

        <div class="modal-actions">
          <button class="primary" id="saveRes">حفظ</button>
        </div>
      `);

      $('#saveRes').onclick = async () => {
        const status = $('#resStatus').value;
        const rescheduled_date = $('#rescheduleDate').value || null;
        const rescheduled_time = $('#rescheduleTime').value || null;

        if (status === 'postponed' && (!rescheduled_date || !rescheduled_time)) {
          toast('حدد الموعد البديل قبل حفظ التأجيل');
          return;
        }

        const { error } = await db.from('reservations')
          .update({
            status,
            rescheduled_date: status === 'postponed' ? rescheduled_date : null,
            rescheduled_time: status === 'postponed' ? rescheduled_time : null,
            updated_at: new Date().toISOString()
          })
          .eq('id', x.id);

        if (error) throw error;

        closeModal();
        toast('تم تحديث الحجز');

        try {
          const result = await sendPushUpdate(
            'send_reservation_status',
            { reference_code: x.reference_code },
            status
          );

          if (!result.sent) {
            toast('تم تحديث الحجز، لكن لم يصل إشعار للزبون');
          }
        } catch (pushError) {
          console.warn('Push notification failed:', pushError);
          toast('تم تحديث الحجز، لكن تعذر إرسال الإشعار');
        }

        loadPage(page);
      };
    };
  });
}
async function products(){const [p,c]=await Promise.all([get('products','*,categories(name_ar)',{order:'sort_order'}),get('categories','*',{order:'sort_order',ascending:true})]);cache.products=p;cache.categories=c;$('#pageContent').innerHTML=`<div class="toolbar"><input id="productSearch" placeholder="ابحث عن منتج"><select id="productCat"><option value="">كل التصنيفات</option>${c.map(x=>`<option value="${x.id}">${esc(x.name_ar)}</option>`).join('')}</select><button class="primary" id="addProduct">+ إضافة منتج</button></div><div id="productRows">${productTable(p)}</div>`;$('#productSearch').oninput=filterProducts;$('#productCat').onchange=filterProducts;$('#addProduct').onclick=()=>editProduct();bindProductButtons()}
function productTable(rows){return `<div class="table-wrap"><table><thead><tr><th>المنتج</th><th>التصنيف</th><th>السعر</th><th>التوفر</th><th>مميز</th><th></th></tr></thead><tbody>${rows.map(x=>`<tr><td><div class="product-cell">${x.image_url?`<img src="${esc(x.image_url)}" loading="lazy">`:'<div class="brand-mark small">B</div>'}<div><b>${esc(x.name_ar)}</b><small>${esc(x.name_en)}</small></div></div></td><td>${esc(x.categories?.name_ar||'—')}</td><td>${money(x.price)}</td><td>${x.is_available?'<span class="pill green">متاح</span>':'<span class="pill red">مخفي</span>'}</td><td>${x.is_featured?'نعم':'—'}</td><td><div class="actions"><button class="small-btn" data-edit-product="${x.id}">تعديل</button><button class="small-btn" data-toggle-product="${x.id}">${x.is_available?'إخفاء':'إظهار'}</button></div></td></tr>`).join('')}</tbody></table></div>`}
function filterProducts(){const q=$('#productSearch').value.toLowerCase(),c=$('#productCat').value;const rows=cache.products.filter(x=>(!c||x.category_id===c)&&(`${x.name_ar} ${x.name_en}`).toLowerCase().includes(q));$('#productRows').innerHTML=productTable(rows);bindProductButtons()}
function bindProductButtons(){document.querySelectorAll('[data-edit-product]').forEach(b=>b.onclick=()=>editProduct(cache.products.find(x=>x.id===b.dataset.editProduct)));document.querySelectorAll('[data-toggle-product]').forEach(b=>b.onclick=async()=>{const x=cache.products.find(v=>v.id===b.dataset.toggleProduct);const {error}=await db.from('products').update({is_available:!x.is_available}).eq('id',x.id);if(error)throw error;toast('تم تحديث توفر المنتج');loadPage('products')})}
async function editProduct(x=null){let variants=[];if(x){variants=await get('product_variants','*',{order:'sort_order',ascending:true});variants=variants.filter(v=>v.product_id===x.id)}const p=x||{name_ar:'',name_en:'',slug:'',price:0,category_id:cache.categories[0]?.id,image_url:'',description_ar:'',description_en:'',is_available:true,is_featured:false,sort_order:cache.products.length};const variantLines=variants.map(v=>`${v.variant_key},${v.label_ar},${v.price}`).join('\n')||'s,صغير,0\nm,وسط,0\nl,كبير,0';openModal(x?'تعديل المنتج':'إضافة منتج',`<form id="productForm"><div class="form-grid"><label>الاسم بالعربي<input name="name_ar" required value="${esc(p.name_ar)}"></label><label>الاسم بالإنجليزي<input name="name_en" required value="${esc(p.name_en)}"></label><label>Slug<input name="slug" required value="${esc(p.slug)}" ${x?'readonly':''}></label><label>السعر الأساسي<input name="price" type="number" min="0" required value="${p.price}"></label><label>التصنيف<select name="category_id">${cache.categories.map(c=>`<option value="${c.id}" ${p.category_id===c.id?'selected':''}>${esc(c.name_ar)}</option>`).join('')}</select></label><label>رابط الصورة<input name="image_url" type="url" value="${esc(p.image_url||'')}"></label><label class="full">الوصف بالعربي<textarea name="description_ar">${esc(p.description_ar||'')}</textarea></label><label class="full">الوصف بالإنجليزي<textarea name="description_en">${esc(p.description_en||'')}</textarea></label><label class="full">الأحجام والأسعار — سطر لكل حجم: المفتاح,الاسم,السعر<textarea name="variants" rows="4" dir="ltr">${esc(variantLines)}</textarea><small class="muted">مثال: s,صغير,6000</small></label><label class="checkline"><input name="is_available" type="checkbox" ${p.is_available?'checked':''}> متاح للبيع</label><label class="checkline"><input name="is_featured" type="checkbox" ${p.is_featured?'checked':''}> منتج مميز</label></div><div class="modal-actions"><button class="primary" type="submit">حفظ المنتج</button></div></form>`);$('#productForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget),data={name_ar:f.get('name_ar').trim(),name_en:f.get('name_en').trim(),slug:f.get('slug').trim(),price:Number(f.get('price')),category_id:f.get('category_id')||null,image_url:f.get('image_url')||null,description_ar:f.get('description_ar')||null,description_en:f.get('description_en')||null,is_available:f.has('is_available'),is_featured:f.has('is_featured')};let res=x?await db.from('products').update(data).eq('id',x.id).select('id').single():await db.from('products').insert(data).select('id').single();if(res.error)throw res.error;const productId=x?.id||res.data.id;const variantText=String(f.get('variants')||'').trim();const parsed=variantText?variantText.split('\n').map(line=>line.split(',').map(v=>v.trim())).filter(a=>a.length===3&&['s','m','l'].includes(a[0])&&a[1]&&Number.isFinite(Number(a[2]))&&Number(a[2])>=0):[];if(variantText&&parsed.length!==variantText.split('\n').length){toast('صيغة الأحجام غير صحيحة. استخدم s أو m أو l');return}if(parsed.length){const rows=parsed.map(([variant_key,label_ar,price],i)=>({product_id:productId,variant_key,label_ar,price:Number(price),sort_order:i,is_active:true}));const vr=await db.from('product_variants').upsert(rows,{onConflict:'product_id,variant_key'});if(vr.error)throw vr.error;const activeKeys=parsed.map(a=>a[0]);const old=await db.from('product_variants').update({is_active:false}).eq('product_id',productId).not('variant_key','in',`(${activeKeys.join(',')})`);if(old.error)throw old.error}closeModal();toast('تم حفظ المنتج والأحجام');loadPage('products')}}
async function categories(){const rows=await get('categories','*',{order:'sort_order',ascending:true});cache.categories=rows;$('#pageContent').innerHTML=`<div class="section-head"><h3>تصنيفات المنيو</h3><button class="primary" id="addCategory">+ تصنيف جديد</button></div><div class="table-wrap"><table><thead><tr><th>العربي</th><th>English</th><th>الرابط</th><th>الحالة</th><th></th></tr></thead><tbody>${rows.map(x=>`<tr><td>${esc(x.name_ar)}</td><td>${esc(x.name_en)}</td><td>${esc(x.slug)}</td><td>${x.is_active?'نشط':'مخفي'}</td><td><button class="small-btn" data-cat="${x.id}">تعديل</button></td></tr>`).join('')}</tbody></table></div>`;$('#addCategory').onclick=()=>editCategory();document.querySelectorAll('[data-cat]').forEach(b=>b.onclick=()=>editCategory(rows.find(x=>x.id===b.dataset.cat)))}
function editCategory(x=null){const c=x||{name_ar:'',name_en:'',slug:'',sort_order:cache.categories.length,is_active:true};openModal(x?'تعديل التصنيف':'تصنيف جديد',`<form id="catForm"><label>الاسم بالعربي<input name="name_ar" required value="${esc(c.name_ar)}"></label><label>English name<input name="name_en" required value="${esc(c.name_en)}"></label><label>Slug<input name="slug" required value="${esc(c.slug)}" ${x?'readonly':''}></label><label class="checkline"><input name="is_active" type="checkbox" ${c.is_active?'checked':''}> نشط</label><div class="modal-actions"><button class="primary">حفظ</button></div></form>`);$('#catForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget),d={name_ar:f.get('name_ar'),name_en:f.get('name_en'),slug:f.get('slug'),is_active:f.has('is_active')};const r=x?await db.from('categories').update(d).eq('id',x.id):await db.from('categories').insert(d);if(r.error)throw r.error;closeModal();toast('تم حفظ التصنيف');loadPage('categories')}}
async function settings(){const rows=await get('site_settings','*');cache.settings=rows;$('#pageContent').innerHTML=`<div class="panel"><h3>إعدادات المتجر</h3><p class="muted">تُعرض القيم الحالية. لا تغيّر إعدادات الدفع الإلكتروني من هنا.</p><div class="table-wrap"><table><thead><tr><th>المفتاح</th><th>القيمة</th><th>الحالة</th></tr></thead><tbody>${rows.map(x=>`<tr><td>${esc(x.key)}</td><td>${esc(JSON.stringify(x.value))}</td><td>${x.is_public?'عام':'خاص'}</td></tr>`).join('')}</tbody></table></div><p class="muted">إدارة مفاتيح الدفع وتغيير بيانات الاتصال تتطلب إعداداً منفصلاً ومراجعة قبل التفعيل.</p></div>`}
function openModal(t,html){$('#modalTitle').textContent=t;$('#modalBody').innerHTML=html;$('#modal').classList.remove('hidden');$('#modal').querySelectorAll('[data-close]').forEach(b=>b.onclick=closeModal)}function closeModal(){$('#modal').classList.add('hidden')}$('#modal').addEventListener('click',e=>{if(e.target.dataset.close!==undefined)closeModal()});function bindGo(){document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>loadPage(b.dataset.go))}
verify().catch(e=>{console.error(e);showLogin();$('#loginError').textContent='تعذر الاتصال: '+e.message});
