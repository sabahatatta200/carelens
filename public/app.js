const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
let state = {
  providers:[], services:[], selectedService:'General Consultation',
  token:localStorage.getItem('carelensToken') || '', user:null,
  liveLocation:null, liveFacilities:[]
};
const money = n => `PKR ${Number(n).toLocaleString()}`;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

async function api(path, options={}) {
  const headers = {'Content-Type':'application/json', ...(options.headers||{})};
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  const res = await fetch(path,{...options,headers});
  const data = await res.json().catch(()=>({}));
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}
function openModal(id){ $('#modalBackdrop').classList.remove('hidden'); $(id).classList.remove('hidden'); }
function closeModals(){ $('#modalBackdrop').classList.add('hidden'); $$('.modal').forEach(m=>m.classList.add('hidden')); }
$$('[data-close]').forEach(b=>b.onclick=closeModals); $('#modalBackdrop').onclick=closeModals;
document.addEventListener('keydown',e=>{ if(e.key==='Escape') closeModals(); });

async function load() {
  [state.providers,state.services] = await Promise.all([api('/api/providers'),api('/api/services')]);
  renderServices(); renderProviders(state.providers); renderComparison();
  if(state.token){ try{ state.user=await api('/api/me'); signedIn(); await renderDashboard(); }catch{ logout(false); } }
}
function renderServices(){
  $('#serviceChips').innerHTML = state.services.map(s=>`<button class="chip ${s.name===state.selectedService?'active':''}" data-service="${esc(s.name)}">${esc(s.name)}</button>`).join('');
  $$('#serviceChips .chip').forEach(b=>b.onclick=()=>{state.selectedService=b.dataset.service;renderServices();renderComparison();});
}
function renderComparison(){
  const catalog=state.services.find(s=>s.name===state.selectedService); if(!catalog){$('#compareResults').innerHTML='';return}
  $('#compareResults').innerHTML=catalog.offers.slice(0,6).map((o,i)=>`<article class="compare-card ${i===0?'best':''}">${i===0?'<span class="best-label">LOWEST PRICE</span>':''}<span class="provider-badge">${esc(o.area)}, ${esc(o.city)}</span><h3>${esc(o.provider)}</h3><div class="price">${money(o.price)} <span class="old-price">${money(o.oldPrice)}</span></div><div class="save">Save ${money(o.oldPrice-o.price)}</div><div class="meta"><span>★ ${esc(o.rating)}</span><span>⏱ ${esc(o.duration)}</span></div><button class="btn btn-primary small" data-book="${esc(o.providerId)}" data-service="${esc(state.selectedService)}">Book this price</button></article>`).join('');
}
function renderProviders(list){
  $('#providerGrid').innerHTML=list.map(p=>`<article class="provider-card"><div class="provider-top"><div><span class="provider-badge">${esc(p.type)}</span><h3>${esc(p.name)}</h3><div class="meta"><span class="rating">★ ${esc(p.rating)}</span><span>${esc(p.reviews)} reviews</span><span>${esc(p.distanceKm)} km</span></div></div></div><p class="muted">${esc(p.area)}, ${esc(p.city)} · ${(p.specialties||[]).map(esc).join(' · ')}</p><div class="provider-services">${p.services.slice(0,3).map(s=>`<div class="service-line"><span>${esc(s.name)}</span><strong>${money(s.price)}</strong></div>`).join('')}</div><div class="provider-actions"><button class="btn btn-primary small" data-book="${esc(p.id)}">Book</button><a class="map-link" target="_blank" rel="noopener" href="https://www.google.com/maps?q=${p.lat},${p.lng}">Map ↗</a></div></article>`).join('') || '<p>No providers found.</p>';
}
$('#searchBtn').onclick=async()=>{ const q=$('#providerSearch').value.trim(); try{ renderProviders(await api('/api/providers?q='+encodeURIComponent(q))); }catch(err){ $('#providerGrid').innerHTML=`<p>${esc(err.message)}</p>`; } };
$('#providerSearch').addEventListener('keydown',e=>{if(e.key==='Enter')$('#searchBtn').click()});

document.addEventListener('click',e=>{
  const b=e.target.closest('[data-book]'); if(!b)return;
  book(b.dataset.book, b.dataset.service || '');
});
window.book = function(providerId, service=''){
  if(!state.user){ openModal('#loginModal'); $('#loginMessage').textContent='Sign in first, then book your appointment.'; return; }
  const p=state.providers.find(x=>x.id===providerId); if(!p)return;
  $('#bookingProviderId').value=p.id; $('#bookingTitle').textContent=`Book at ${p.name}`;
  $('#bookingService').innerHTML=p.services.map(s=>`<option ${s.name===service?'selected':''}>${esc(s.name)}</option>`).join('');
  const tomorrow=new Date(Date.now()+86400000); $('#bookingDate').min=new Date().toISOString().slice(0,10); $('#bookingDate').value=tomorrow.toISOString().slice(0,10); $('#bookingMessage').textContent=''; openModal('#bookingModal');
};
$('#bookingForm').onsubmit=async e=>{e.preventDefault(); try{ const booking=await api('/api/bookings',{method:'POST',body:JSON.stringify({providerId:$('#bookingProviderId').value,service:$('#bookingService').value,patientName:$('#patientName').value,date:$('#bookingDate').value,time:$('#bookingTime').value})}); $('#bookingMessage').classList.add('success'); $('#bookingMessage').textContent=`Booked! Reference ${booking.id}`; setTimeout(async()=>{closeModals();await renderDashboard();document.querySelector('#dashboard').scrollIntoView();},900);}catch(err){$('#bookingMessage').textContent=err.message;} };

// Live nearby healthcare locator
function locationStatus(text, type=''){ $('#liveStatus').className='live-status '+type; $('#liveStatus').textContent=text; }
function facilityDetails(f){
  const specs=(f.specialties||[]).length ? f.specialties.slice(0,4).map(esc).join(' · ') : 'Specialty not listed';
  return `<article class="live-card">
    <div class="live-card-top"><div><span class="provider-badge">${esc(f.type)}</span><h3>${esc(f.name)}</h3></div>${f.emergency?'<span class="emergency-tag">Emergency</span>':''}</div>
    <div class="meta live-meta"><span>📍 ${Number(f.distanceKm||0).toFixed(1)} km</span><span>🩺 ${specs}</span></div>
    ${f.address?`<p class="muted live-address">${esc(f.address)}</p>`:''}
    <dl class="facility-facts">
      ${f.openingHours?`<div><dt>Hours</dt><dd>${esc(f.openingHours)}</dd></div>`:''}
      ${f.phone?`<div><dt>Phone</dt><dd>${esc(f.phone)}</dd></div>`:''}
      ${f.operator?`<div><dt>Operator</dt><dd>${esc(f.operator)}</dd></div>`:''}
      <div><dt>Source</dt><dd>${esc(f.source)}</dd></div>
    </dl>
    <div class="provider-actions live-actions"><a class="btn btn-primary small" target="_blank" rel="noopener" href="${esc(f.mapUrl)}">Open map</a>${f.website?`<a class="map-link" target="_blank" rel="noopener" href="${esc(f.website)}">Website ↗</a>`:''}<a class="map-link" target="_blank" rel="noopener" href="https://pmdc.pk/">PM&DC ↗</a></div>
  </article>`;
}
function renderLiveFacilities(data){
  state.liveFacilities=data.facilities||[];
  $('#liveResults').innerHTML=state.liveFacilities.length ? state.liveFacilities.map(facilityDetails).join('') : '<div class="no-results">No mapped healthcare facilities were found in this radius. Try a larger radius or a nearby area.</div>';
  const fallback=data.source.includes('fallback');
  if(fallback && !state.liveFacilities.length){
    $('#liveResults').innerHTML='<div class="no-results">The live map service is busy right now. Please try again in a minute.</div>';
    return locationStatus('Live map data is busy. Try again in a minute.','warning');
  }
  locationStatus(fallback ? `Live map data is busy, so ${state.liveFacilities.length} sample demo facilit${state.liveFacilities.length===1?'y is':'ies are'} shown. Try again in a minute for live results.` : `${state.liveFacilities.length} nearby result${state.liveFacilities.length===1?'':'s'} · ${data.source}.`, fallback?'warning':'success');
}
async function loadNearby(){
  if(!state.liveLocation) return locationStatus('Choose your location first.');
  const kind=$('#kindFilter').value, radius=$('#radiusFilter').value;
  locationStatus('Loading live healthcare data…','loading');
  $('#liveResults').innerHTML='<div class="loading-card">Searching hospitals, clinics and doctor practices…</div>';
  try{
    const q=new URLSearchParams({lat:state.liveLocation.lat,lng:state.liveLocation.lng,kind,radius});
    const data=await api('/api/nearby?'+q.toString());
    renderLiveFacilities(data);
  }catch(err){
    $('#liveResults').innerHTML=''; locationStatus(err.message,'error');
  }
}
function useBrowserLocation(){
  if(!navigator.geolocation){locationStatus('Your browser does not support location access. Search a city or area instead.','error');return;}
  locationStatus('Requesting your location…','loading');
  navigator.geolocation.getCurrentPosition(pos=>{
    state.liveLocation={lat:pos.coords.latitude,lng:pos.coords.longitude,label:'Your current location'};
    $('#locationChoices').innerHTML=`<span class="selected-location">📍 ${esc(state.liveLocation.label)}</span>`;
    loadNearby();
  },()=>locationStatus('Location permission was not available. Search a city or area instead.','error'),{enableHighAccuracy:false,timeout:10000,maximumAge:300000});
}
$('#useLocationBtn').onclick=useBrowserLocation;
$('#citySearchBtn').onclick=async()=>{
  const q=$('#liveCity').value.trim(); if(!q)return locationStatus('Enter a city, neighbourhood or area in Pakistan.','error');
  locationStatus('Finding that area…','loading');
  try{
    const data=await api('/api/geocode?q='+encodeURIComponent(q));
    if(!data.results.length){ $('#locationChoices').innerHTML=''; return locationStatus('No matching Pakistani location found. Try a broader city or area name.','error'); }
    $('#locationChoices').innerHTML=data.results.map((x,i)=>`<button class="location-choice" data-i="${i}">📍 ${esc(x.name)}</button>`).join('');
    $$('#locationChoices .location-choice').forEach(btn=>btn.onclick=()=>{
      const x=data.results[Number(btn.dataset.i)]; state.liveLocation={lat:x.lat,lng:x.lng,label:x.name};
      $('#locationChoices').innerHTML=`<span class="selected-location">📍 ${esc(x.name)}</span>`; loadNearby();
    });
    locationStatus('Choose the correct area from the matches below.');
  }catch(err){ locationStatus(err.message,'error'); }
};
$('#liveCity').addEventListener('keydown',e=>{if(e.key==='Enter'){$('#citySearchBtn').click();}});
$('#kindFilter').onchange=()=>state.liveLocation&&loadNearby();
$('#radiusFilter').onchange=()=>state.liveLocation&&loadNearby();

// Care Guide Agent
$('#guideReportFile').onchange=async e=>{
  const file=e.target.files?.[0]; if(!file)return;
  if(file.size>250000){$('#reportFileNote').textContent='That file is too large for this demo. Use a file under 250 KB or paste the important values.';return;}
  try{
    const text=await file.text(); $('#guideReport').value=text.slice(0,12000); $('#reportFileNote').textContent=`Loaded ${file.name}. Review the text before submitting.`;
  }catch{ $('#reportFileNote').textContent='Could not read this file. Paste the key findings in the report box instead.'; }
};
async function locationForGuide(){
  if(!$('#guideUseLocation').checked)return null;
  if(state.liveLocation)return state.liveLocation;
  if(!navigator.geolocation)return null;
  return new Promise(resolve=>navigator.geolocation.getCurrentPosition(
    pos=>resolve({lat:pos.coords.latitude,lng:pos.coords.longitude,label:'Your current location'}),
    ()=>resolve(null),{enableHighAccuracy:false,timeout:8000,maximumAge:300000}
  ));
}
function renderGuideResult(r){
  const urgencyClass=r.urgency==='emergency'?'emergency-result':r.urgency==='urgent'?'urgent-result':'normal-result';
  const nearby=(r.nearby||[]);
  $('#guideResult').className='guide-result';
  $('#guideResult').innerHTML=`
    <div class="guide-summary ${urgencyClass}">
      <span class="guide-kicker">Suggested care route</span>
      <h3>${esc(r.careLevel)}</h3>
      <div class="specialist-chip">Consider: ${esc(r.specialty)}</div>
      ${r.emergencyNote?`<div class="emergency-note">${esc(r.emergencyNote)}</div>`:''}
      <ul>${(r.reasons||[]).map(x=>`<li>${esc(x)}</li>`).join('')}</ul>
    </div>
    <div class="guide-disclaimer"><strong>Important:</strong> ${esc(r.disclaimer)}</div>
    <div class="guide-nearby-head"><h4>Suggested nearby facilities</h4><span>${esc(r.locationSource)}</span></div>
    ${nearby.length ? `<div class="agent-facilities">${nearby.map(f=>`<article class="agent-facility"><div><strong>${esc(f.name)}</strong><span>${esc(f.type)} · ${Number(f.distanceKm||0).toFixed(1)} km</span></div><div class="agent-tags">${f.emergency?'<span>Emergency</span>':''}${(f.specialties||[]).slice(0,2).map(s=>`<span>${esc(s)}</span>`).join('')}</div><a target="_blank" rel="noopener" href="${esc(f.mapUrl)}">Map ↗</a></article>`).join('')}</div>` : `<p class="muted">Share/choose your location to add nearby facility suggestions. You can also use the Live Nearby section above.</p>`}
    <div class="rank-note">Facilities are ranked by mapped specialty match, emergency capability tags and distance—not by clinical quality. Verify individual doctors on <a target="_blank" rel="noopener" href="https://pmdc.pk/">PM&DC</a>.</div>
    <div class="privacy-note">🔒 ${esc(r.privacy)}</div>`;
}
$('#careGuideForm').onsubmit=async e=>{
  e.preventDefault();
  const symptoms=$('#guideSymptoms').value.trim(); if(!symptoms){$('#guideMessage').textContent='Please describe the symptoms or problem.';return;}
  $('#guideMessage').classList.remove('success'); $('#guideMessage').textContent='Care Guide is reviewing your information…';
  $('#guideResult').className='guide-result loading-guide'; $('#guideResult').innerHTML='<div class="guide-placeholder"><div class="guide-icon pulse">✦</div><h3>Building your care route…</h3><p>Checking urgency, specialist category and nearby facilities.</p></div>';
  const loc=await locationForGuide(); if(loc && !state.liveLocation)state.liveLocation=loc;
  const payload={
    symptoms, age:$('#guideAge').value, severity:$('#guideSeverity').value, duration:$('#guideDuration').value,
    history:$('#guideHistory').value, medications:$('#guideMeds').value, pregnancy:$('#guidePregnancy').value,
    reportText:$('#guideReport').value,
    lat:loc?.lat, lng:loc?.lng
  };
  try{
    const r=await api('/api/care-guide',{method:'POST',body:JSON.stringify(payload)}); renderGuideResult(r); $('#guideMessage').textContent='';
  }catch(err){ $('#guideMessage').textContent=err.message; $('#guideResult').className='guide-result empty-guide'; $('#guideResult').innerHTML='<div class="guide-placeholder"><h3>Could not create guidance</h3><p>Please try again.</p></div>'; }
};

$('#loginOpen').onclick=()=> state.user ? document.querySelector('#dashboard').scrollIntoView() : openModal('#loginModal');
$('#loginBtn').onclick=async()=>{try{ const d=await api('/api/login',{method:'POST',body:JSON.stringify({email:$('#loginEmail').value,password:$('#loginPassword').value})}); state.token=d.token;state.user=d.user;localStorage.setItem('carelensToken',d.token);$('#loginMessage').classList.add('success');$('#loginMessage').textContent='Signed in successfully.';signedIn();setTimeout(async()=>{closeModals();await renderDashboard();},600);}catch(err){$('#loginMessage').classList.remove('success');$('#loginMessage').textContent=err.message;}};
function signedIn(){ $('#loginOpen').textContent=state.user?.name || 'My Care'; $('#dashboardHint').textContent=`Signed in as ${state.user?.email || ''}`; }
function logout(refresh=true){state.token='';state.user=null;localStorage.removeItem('carelensToken');$('#loginOpen').textContent='Demo Login';if(refresh)renderDashboard();}
async function renderDashboard(){
  if(!state.user){$('#dashboardContent').className='dashboard-empty';$('#dashboardContent').innerHTML='Sign in with <strong>demo@carelens.health</strong> / <strong>CareLens123!</strong> to view your appointments.';return}
  let bookings=[];try{bookings=await api('/api/bookings')}catch{}
  if(!bookings.length){$('#dashboardContent').className='dashboard-empty';$('#dashboardContent').innerHTML='You have no appointments yet. Compare prices and book your first appointment.';return}
  $('#dashboardContent').className='booking-grid';$('#dashboardContent').innerHTML=bookings.map(b=>`<article class="booking-card"><h3>${esc(b.service)}</h3><p>${esc(b.provider)} · ${esc(b.area)}</p><p>${esc(b.date)} at ${esc(b.time)}</p><p><strong>${money(b.price)}</strong></p><div class="status-row"><span class="status-pill">${esc(b.status)}</span><span class="${b.paymentStatus==='Paid'?'paid':'unpaid'}">${esc(b.paymentStatus)}${b.receiptId?' · '+esc(b.receiptId):''}</span></div>${b.paymentStatus!=='Paid'?`<button class="btn btn-primary small" style="margin-top:14px" onclick="payBooking('${esc(b.id)}')">Demo payment</button>`:''}</article>`).join('');
}
window.payBooking=id=>{ $('#paymentBookingId').value=id;$('#paymentMessage').textContent='';openModal('#paymentModal'); };
$('#payBtn').onclick=async()=>{try{const p=await api('/api/payments',{method:'POST',body:JSON.stringify({bookingId:$('#paymentBookingId').value,method:$('#paymentMethod').value})});$('#paymentMessage').classList.add('success');$('#paymentMessage').textContent=`Payment successful. Receipt ${p.id}`;setTimeout(async()=>{closeModals();await renderDashboard();},900);}catch(err){$('#paymentMessage').textContent=err.message;}};

load().catch(err=>{console.error(err);document.body.insertAdjacentHTML('afterbegin','<div style="padding:12px;background:#fff0f0;color:#8b2727;text-align:center">Could not load CareLens data. Make sure the Node server is running.</div>')});
