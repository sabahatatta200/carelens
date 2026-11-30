const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const DATA = path.join(__dirname, 'data');
const PROVIDERS_FILE = path.join(DATA, 'providers.json');
const BOOKINGS_FILE = path.join(DATA, 'bookings.json');
const PAYMENTS_FILE = path.join(DATA, 'payments.json');
const sessions = new Map();

const DEMO_USER = { id:'u-demo', name:'Demo Patient', email:'demo@carelens.health', password:'CareLens123!' };
const PMDC_URL = 'https://pmdc.pk/';
// Public Overpass mirrors. They are asked in parallel and the first good answer wins,
// because any single mirror can be busy ("at capacity") for minutes at a time.
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter'
];

const PAKISTAN_CITY_FALLBACK = [
  {name:'Islamabad, Islamabad Capital Territory, Pakistan',lat:33.6844,lng:73.0479},
  {name:'Rawalpindi, Punjab, Pakistan',lat:33.5651,lng:73.0169},
  {name:'Lahore, Punjab, Pakistan',lat:31.5204,lng:74.3587},
  {name:'Karachi, Sindh, Pakistan',lat:24.8607,lng:67.0011},
  {name:'Peshawar, Khyber Pakhtunkhwa, Pakistan',lat:34.0151,lng:71.5249},
  {name:'Quetta, Balochistan, Pakistan',lat:30.1798,lng:66.9750},
  {name:'Faisalabad, Punjab, Pakistan',lat:31.4504,lng:73.1350},
  {name:'Multan, Punjab, Pakistan',lat:30.1575,lng:71.5249},
  {name:'Hyderabad, Sindh, Pakistan',lat:25.3960,lng:68.3578},
  {name:'Sialkot, Punjab, Pakistan',lat:32.4945,lng:74.5229},
  {name:'Gujranwala, Punjab, Pakistan',lat:32.1877,lng:74.1945},
  {name:'Abbottabad, Khyber Pakhtunkhwa, Pakistan',lat:34.1688,lng:73.2215}
];
function fallbackGeocode(query){
  const q=String(query||'').toLowerCase();
  return PAKISTAN_CITY_FALLBACK.filter(x=>x.name.toLowerCase().includes(q) || q.split(/[,\s]+/).some(w=>w.length>3 && x.name.toLowerCase().includes(w))).slice(0,5).map(x=>({...x,type:'city (offline fallback)'}));
}


function readJson(file, fallback=[]) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJson(file, value) { fs.writeFileSync(file, JSON.stringify(value, null, 2)); }
function json(res, status, body) {
  res.writeHead(status, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  res.end(JSON.stringify(body));
}
class BadRequest extends Error {}
function body(req) {
  return new Promise((resolve, reject) => {
    let raw='', tooLarge=false;
    req.on('data', c => {
      if (tooLarge) return;
      raw += c;
      if (raw.length > 2e6) { tooLarge=true; reject(new BadRequest('Request is too large')); }
    });
    req.on('end', () => {
      if (tooLarge) return;
      try { resolve(raw ? JSON.parse(raw) : {}); } catch { reject(new BadRequest('Request body must be valid JSON')); }
    });
    req.on('error', reject);
  });
}
function tokenFrom(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7) : '';
}
function currentUser(req) { return sessions.get(tokenFrom(req)) || null; }
function mime(file) {
  const ext = path.extname(file).toLowerCase();
  return ({'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.svg':'image/svg+xml','.webp':'image/webp','.ico':'image/x-icon'})[ext] || 'application/octet-stream';
}
function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  const safe = path.normalize(rel).replace(/^(\.\.(\/|\\|$))+/, '');
  const file = path.join(PUBLIC, safe);
  if (!file.startsWith(PUBLIC + path.sep)) return false;
  try {
    const st = fs.statSync(file);
    if (!st.isFile()) return false;
    res.writeHead(200, {'Content-Type':mime(file)});
    if (req.method === 'HEAD') res.end();
    else fs.createReadStream(file).pipe(res);
    return true;
  } catch { return false; }
}

function serviceCatalog(providers) {
  const map = new Map();
  providers.forEach(p => p.services.forEach(s => {
    if (!map.has(s.name)) map.set(s.name, []);
    map.get(s.name).push({ providerId:p.id, provider:p.name, area:p.area, city:p.city, rating:p.rating, price:s.price, oldPrice:s.oldPrice, duration:s.duration });
  }));
  return [...map.entries()].map(([name, offers]) => ({
    name,
    from: Math.min(...offers.map(o=>o.price)),
    to: Math.max(...offers.map(o=>o.price)),
    offers: offers.sort((a,b)=>a.price-b.price)
  })).sort((a,b)=>a.name.localeCompare(b.name));
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const r = 6371;
  const toRad = d => d * Math.PI / 180;
  const dLat = toRad(lat2-lat1), dLon = toRad(lon2-lon1);
  const a = Math.sin(dLat/2)**2 + Math.cos(toRad(lat1))*Math.cos(toRad(lat2))*Math.sin(dLon/2)**2;
  return r * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}

function splitTags(value='') {
  return String(value).split(/[;,]/).map(x=>x.trim()).filter(Boolean);
}
function titleCase(v='') { return String(v).replaceAll('_',' ').replace(/\b\w/g,m=>m.toUpperCase()); }
function normalizeOsmFacility(el, origin) {
  const t = el.tags || {};
  const lat = Number(el.lat ?? el.center?.lat);
  const lng = Number(el.lon ?? el.center?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const rawType = t.healthcare || t.amenity || 'healthcare';
  const specialties = splitTags(t['healthcare:speciality'] || t['healthcare:specialty'] || t.speciality || '');
  const address = [t['addr:housenumber'],t['addr:street'],t['addr:suburb'],t['addr:city']].filter(Boolean).join(', ');
  const name = t.name || t.operator || `${titleCase(rawType)} near you`;
  return {
    id:`osm-${el.type}-${el.id}`,
    name,
    type:titleCase(rawType),
    lat,lng,
    distanceKm: origin ? Number(haversineKm(origin.lat, origin.lng, lat, lng).toFixed(1)) : null,
    specialties:specialties.map(titleCase),
    emergency:String(t.emergency || '').toLowerCase() === 'yes' || String(t['emergency:department'] || '').toLowerCase() === 'yes',
    openingHours:t.opening_hours || '',
    phone:t.phone || t['contact:phone'] || '',
    website:t.website || t['contact:website'] || '',
    operator:t.operator || '',
    address,
    source:'OpenStreetMap',
    mapUrl:`https://www.google.com/maps?q=${lat},${lng}`,
    pmdcUrl:PMDC_URL
  };
}

async function fetchWithTimeout(url, options={}, ms=12000) {
  if (typeof fetch !== 'function') throw new Error('Live locator needs Node.js 18 or newer.');
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(), ms);
  try { return await fetch(url, {...options, signal:controller.signal}); }
  finally { clearTimeout(timer); }
}

async function queryOverpass(lat, lng, radius=12000) {
  const r = Math.max(1000, Math.min(Number(radius)||12000, 30000));
  const q = `[out:json][timeout:20];(
    nwr(around:${r},${lat},${lng})[amenity~"^(hospital|clinic|doctors|pharmacy|dentist)$"];
    nwr(around:${r},${lat},${lng})[healthcare~"^(hospital|clinic|doctor|doctors|pharmacy|dentist|laboratory|physiotherapist)$"];
  );out center tags;`;
  if (typeof fetch !== 'function') throw new Error('Live locator needs Node.js 18 or newer.');
  const controllers = OVERPASS_ENDPOINTS.map(() => new AbortController());
  const timer = setTimeout(() => controllers.forEach(c => c.abort()), 15000);
  try {
    return await Promise.any(OVERPASS_ENDPOINTS.map(async (endpoint, i) => {
      const res = await fetch(endpoint, {
        method:'POST',
        headers:{'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8','User-Agent':'CareLens-Portfolio/1.2'},
        body:'data='+encodeURIComponent(q),
        signal:controllers[i].signal
      });
      if (!res.ok) throw new Error(`Live map service returned ${res.status}`);
      const data = await res.json();
      if (!Array.isArray(data.elements)) throw new Error('Live map service sent an unexpected answer');
      controllers.forEach((c, j) => { if (j !== i) c.abort(); });
      return data.elements.map(x=>normalizeOsmFacility(x,{lat,lng})).filter(Boolean);
    }));
  } catch {
    throw new Error('Live map service is unavailable');
  } finally {
    clearTimeout(timer);
  }
}

async function geocodePakistan(query) {
  const url = 'https://nominatim.openstreetmap.org/search?' + new URLSearchParams({
    format:'jsonv2', q:query, countrycodes:'pk', limit:'5', addressdetails:'1'
  });
  const res = await fetchWithTimeout(url, {headers:{'User-Agent':'CareLens-Portfolio/1.1','Accept-Language':'en'}}, 10000);
  if (!res.ok) throw new Error('Location lookup is unavailable');
  const rows = await res.json();
  return rows.map(x=>({
    name:x.display_name,
    lat:Number(x.lat),
    lng:Number(x.lon),
    type:x.type || x.addresstype || ''
  }));
}

function localFallbackFacilities(lat,lng,maxKm=Infinity) {
  return readJson(PROVIDERS_FILE).map(p=>({
    id:p.id,name:p.name,type:p.type,lat:p.lat,lng:p.lng,
    distanceKm:Number(haversineKm(lat,lng,p.lat,p.lng).toFixed(1)),
    specialties:p.specialties || [], emergency:(p.specialties||[]).some(x=>/emergency/i.test(x)),
    openingHours:'',phone:'',website:'',operator:'',address:`${p.area}, ${p.city}`,
    source:'CareLens sample fallback',mapUrl:`https://www.google.com/maps?q=${p.lat},${p.lng}`,pmdcUrl:PMDC_URL
  })).filter(f=>f.distanceKm<=maxKm).sort((a,b)=>a.distanceKm-b.distanceKm);
}

const SPECIALTY_RULES = [
  { specialty:'Cardiology', words:['chest pain','heart','palpitation','fast heartbeat','irregular heartbeat','blood pressure'] },
  { specialty:'Neurology', words:['severe headache','migraine','seizure','numbness','tingling','weakness','dizziness','fainting'] },
  { specialty:'Pulmonology', words:['breathing','shortness of breath','wheezing','persistent cough','asthma','lung'] },
  { specialty:'Gastroenterology', words:['stomach','abdominal','abdomen','vomit','nausea','diarrhea','constipation','acid reflux','liver'] },
  { specialty:'Dermatology', words:['rash','skin','itch','acne','eczema','hair loss'] },
  { specialty:'Orthopedics', words:['joint','bone','back pain','knee','shoulder','fracture','sprain'] },
  { specialty:'ENT', words:['ear pain','hearing','sore throat','tonsil','sinus','nose'] },
  { specialty:'Ophthalmology', words:['eye','vision','blurred vision'] },
  { specialty:'Urology', words:['urine','urinary','kidney stone','bladder','prostate'] },
  { specialty:'Nephrology', words:['kidney disease','dialysis','creatinine'] },
  { specialty:'Endocrinology', words:['diabetes','thyroid','hormone','blood sugar'] },
  { specialty:'Obstetrics & Gynecology', words:['pregnan','period','menstrual','pelvic','vaginal','gynec','gynae'] },
  { specialty:'Pediatrics', words:['child','baby','infant','toddler','pediatric'] },
  { specialty:'Psychiatry / Psychology', words:['anxiety','depression','panic','mental health','insomnia','stress'] },
  { specialty:'Dentistry', words:['tooth','teeth','gum','dental','jaw pain'] },
  { specialty:'Hematology', words:['anemia','haemoglobin','hemoglobin','platelet','blood disorder'] },
  { specialty:'General Medicine', words:['fever','fatigue','weakness','infection','body ache','cold','flu'] }
];
const EMERGENCY_RULES = [
  'severe chest pain','cannot breathe','can\'t breathe','difficulty breathing','unconscious','not responding','severe bleeding','heavy bleeding',
  'face droop','one side weakness','slurred speech','stroke','seizure lasting','severe allergic','anaphylaxis','suicidal','overdose'
];

function chooseSpecialty(text) {
  const lower = text.toLowerCase();
  let best = {specialty:'General Medicine',score:0};
  for (const rule of SPECIALTY_RULES) {
    const score = rule.words.reduce((n,w)=>n+(lower.includes(w)?1:0),0);
    if (score > best.score) best = {specialty:rule.specialty,score};
  }
  return best.specialty;
}
function careGuidance(input) {
  const text = [input.symptoms,input.history,input.reportText,input.medications,input.duration,input.pregnancy].filter(Boolean).join(' ').toLowerCase();
  const emergencyHits = EMERGENCY_RULES.filter(w=>text.includes(w));
  const chestBreathing = /chest pain/.test(text) && /(shortness of breath|difficulty breathing|sweating|faint|jaw pain|arm pain)/.test(text);
  const strokePattern = /(face droop|slurred speech|one side weakness|sudden weakness)/.test(text);
  const pregnancyEmergency = /(pregnan|postpartum)/.test(text) && /(heavy bleeding|severe bleeding|severe abdominal pain|severe headache|vision changes)/.test(text);
  if (chestBreathing) emergencyHits.push('chest pain with concerning associated symptoms');
  if (strokePattern) emergencyHits.push('possible stroke warning signs');
  if (pregnancyEmergency) emergencyHits.push('pregnancy/postpartum warning signs');
  const severity = Math.min(10, Math.max(0, Number(input.severity) || 0));
  const age = input.age === '' || input.age == null ? NaN : Number(input.age);
  const hasAge = Number.isFinite(age) && age >= 0 && age <= 120;
  const textSpecialty = chooseSpecialty(text);
  let specialty = textSpecialty;
  if (hasAge && age < 16 && specialty === 'General Medicine') specialty = 'Pediatrics';
  const infantFever = hasAge && age < 1 && /fever|temperature/.test(text);
  let careLevel='Routine appointment';
  let urgency='routine';
  if (emergencyHits.length || severity >= 9) { careLevel='Emergency department now'; urgency='emergency'; }
  else if (severity >= 7 || infantFever || /high fever|persistent vomiting|worsening rapidly|severe pain/.test(text)) { careLevel='Same-day urgent assessment'; urgency='urgent'; }
  else if (severity >= 4) { careLevel='Book a clinician within 24–48 hours'; urgency='soon'; }
  const reasons=[];
  if (textSpecialty !== 'General Medicine') reasons.push(`Your description contains terms commonly routed to ${textSpecialty}.`);
  else if (specialty === 'General Medicine') reasons.push('A general physician is a reasonable first point of assessment when the symptoms are broad or unclear.');
  if (severity) reasons.push(`You rated the symptom severity ${severity}/10.`);
  if (infantFever) reasons.push('A fever in a baby under 1 year old should be checked by a doctor the same day.');
  else if (hasAge && age < 16) reasons.push('For a child, a pediatrician is usually the best first point of assessment.');
  else if (hasAge && age >= 65) reasons.push('Older adults can get worse faster, so do not delay the appointment if symptoms change.');
  if (input.history) reasons.push('Your medical history should be reviewed by the clinician before deciding on treatment.');
  if (input.reportText) reasons.push('You included report/lab information that should be interpreted alongside symptoms and examination.');
  return {specialty,careLevel,urgency,emergencyHits,reasons};
}
function facilityMatchesSpecialty(f, specialty) {
  const s = specialty.toLowerCase();
  const aliases = {
    'obstetrics & gynecology':['gynaecology','gynecology','obstetrics','women'],
    'psychiatry / psychology':['psychiatry','psychology','mental'],
    'general medicine':['general','internal','family'],
    'dentistry':['dentist','dental'],
    'ent':['ear','nose','throat','ent']
  };
  const keys = [s,...(aliases[s]||[])];
  const hay = [f.type,...(f.specialties||[]),f.name,f.operator].join(' ').toLowerCase();
  return keys.some(k=>hay.includes(k));
}
function rankFacilities(facilities, specialty, urgency) {
  return facilities.map(f=>{
    let score=0;
    if (facilityMatchesSpecialty(f,specialty)) score += 60;
    if (urgency==='emergency' && f.emergency) score += 80;
    if (urgency==='emergency' && /hospital/i.test(f.type)) score += 35;
    if (/hospital/i.test(f.type)) score += 12;
    score += Math.max(0,25-(f.distanceKm||25));
    return {...f,matchScore:Math.round(score)};
  }).sort((a,b)=>b.matchScore-a.matchScore || (a.distanceKm||999)-(b.distanceKm||999));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const p = url.pathname;
  try {
    if ((req.method === 'GET' || req.method === 'HEAD') && p === '/api/health') {
      if (req.method === 'HEAD') { res.writeHead(200, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}); return res.end(); }
      return json(res,200,{ok:true,app:'CareLens',liveLocator:true,medicalGuide:true});
    }
    if (req.method === 'GET' && p === '/api/providers') {
      let providers = readJson(PROVIDERS_FILE);
      const service = (url.searchParams.get('service') || '').toLowerCase();
      const q = (url.searchParams.get('q') || '').toLowerCase();
      if (service) providers = providers.filter(x => x.services.some(s=>s.name.toLowerCase().includes(service)));
      if (q) providers = providers.filter(x => [x.name,x.type,x.city,x.area,...x.specialties].join(' ').toLowerCase().includes(q));
      return json(res,200,providers);
    }
    if (req.method === 'GET' && p === '/api/services') {
      return json(res,200,serviceCatalog(readJson(PROVIDERS_FILE)));
    }
    if (req.method === 'GET' && p === '/api/geocode') {
      const q=(url.searchParams.get('q')||'').trim();
      if (!q) return json(res,400,{error:'Enter a city or area in Pakistan'});
      try { return json(res,200,{results:await geocodePakistan(q),source:'OpenStreetMap Nominatim'}); }
      catch(e){
        const fallback=fallbackGeocode(q);
        if (fallback.length) return json(res,200,{results:fallback,source:'CareLens offline Pakistan city fallback',warning:'Live geocoding was unavailable.'});
        return json(res,503,{error:e.message});
      }
    }
    if (req.method === 'GET' && p === '/api/nearby') {
      const lat=Number(url.searchParams.get('lat')), lng=Number(url.searchParams.get('lng'));
      const radius=Number(url.searchParams.get('radius')||12000);
      const kind=(url.searchParams.get('kind')||'all').toLowerCase();
      const specialty=(url.searchParams.get('specialty')||'').toLowerCase();
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return json(res,400,{error:'Valid latitude and longitude are required'});
      let facilities, source='OpenStreetMap live';
      try { facilities=await queryOverpass(lat,lng,radius); }
      catch(e){ facilities=localFallbackFacilities(lat,lng,Math.max(1,radius/1000)); source='CareLens local fallback (live map busy)'; }
      if (kind !== 'all') facilities=facilities.filter(f=>f.type.toLowerCase().includes(kind.replace('doctor','doctor')) || (kind==='doctor' && /doctor|clinic/i.test(f.type)));
      if (specialty) {
        const matched=facilities.filter(f=>facilityMatchesSpecialty(f,specialty));
        if (matched.length) facilities=matched;
      }
      facilities=facilities.sort((a,b)=>(a.distanceKm||999)-(b.distanceKm||999)).slice(0,30);
      return json(res,200,{source,facilities,pmdcUrl:PMDC_URL,notice:'Location and specialty data may be incomplete. Verify individual doctor registration and qualifications with PM&DC.'});
    }
    if (req.method === 'POST' && p === '/api/care-guide') {
      const b=await body(req);
      if (!String(b.symptoms||'').trim()) return json(res,400,{error:'Please describe the current symptoms or problem'});
      const guidance=careGuidance(b);
      let nearby=[]; let locationSource='Not requested';
      const lat=Number(b.lat), lng=Number(b.lng);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        try {
          const facilities=await queryOverpass(lat,lng,15000);
          nearby=rankFacilities(facilities,guidance.specialty,guidance.urgency).slice(0,5);
          locationSource='OpenStreetMap live';
        } catch(e) {
          nearby=rankFacilities(localFallbackFacilities(lat,lng,50),guidance.specialty,guidance.urgency).slice(0,5);
          locationSource='CareLens local fallback';
        }
      }
      return json(res,200,{
        ...guidance,
        nearby,
        locationSource,
        disclaimer:'CareLens provides routing guidance, not a diagnosis or treatment plan. A qualified clinician must assess symptoms, medical history and reports before treatment decisions.',
        emergencyNote:guidance.urgency==='emergency' ? 'Do not wait for an online recommendation. Go to the nearest emergency department or call your local emergency service / Rescue 1122 where available.' : '',
        privacy:'The information submitted to this guide is used to create this response and is not written to CareLens data files.',
        pmdcUrl:PMDC_URL
      });
    }
    if (req.method === 'POST' && p === '/api/login') {
      const b = await body(req);
      if (b.email !== DEMO_USER.email || b.password !== DEMO_USER.password) return json(res,401,{error:'Invalid demo email or password'});
      const token = crypto.randomBytes(24).toString('hex');
      const user = { id:DEMO_USER.id, name:DEMO_USER.name, email:DEMO_USER.email };
      sessions.set(token,user);
      return json(res,200,{token,user});
    }
    if (req.method === 'GET' && p === '/api/me') {
      const user = currentUser(req);
      return user ? json(res,200,user) : json(res,401,{error:'Please sign in'});
    }
    if (req.method === 'GET' && p === '/api/bookings') {
      const user = currentUser(req);
      if (!user) return json(res,401,{error:'Please sign in'});
      return json(res,200,readJson(BOOKINGS_FILE).filter(x=>x.userId===user.id).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)));
    }
    if (req.method === 'POST' && p === '/api/bookings') {
      const user = currentUser(req);
      if (!user) return json(res,401,{error:'Please sign in before booking'});
      const b = await body(req);
      if (!b.providerId || !b.service || !b.date || !b.time || !b.patientName) return json(res,400,{error:'Please complete all appointment fields'});
      const providers = readJson(PROVIDERS_FILE);
      const provider = providers.find(x=>x.id===b.providerId);
      const service = provider?.services.find(x=>x.name===b.service);
      if (!provider || !service) return json(res,400,{error:'Provider or service not found'});
      const bookings = readJson(BOOKINGS_FILE);
      const booking = {
        id:'BK-'+Date.now().toString(36).toUpperCase(), userId:user.id, patientName:b.patientName,
        providerId:provider.id, provider:provider.name, area:provider.area, service:service.name, price:service.price,
        date:b.date, time:b.time, status:'Confirmed', paymentStatus:'Unpaid', createdAt:new Date().toISOString()
      };
      bookings.push(booking); writeJson(BOOKINGS_FILE,bookings);
      return json(res,201,booking);
    }
    if (req.method === 'POST' && p === '/api/payments') {
      const user = currentUser(req);
      if (!user) return json(res,401,{error:'Please sign in'});
      const b = await body(req);
      const bookings = readJson(BOOKINGS_FILE);
      const booking = bookings.find(x=>x.id===b.bookingId && x.userId===user.id);
      if (!booking) return json(res,404,{error:'Booking not found'});
      if (booking.paymentStatus === 'Paid') return json(res,400,{error:'This booking is already paid'});
      const receipt = 'CL-'+crypto.randomBytes(4).toString('hex').toUpperCase();
      const payments = readJson(PAYMENTS_FILE);
      const payment = { id:receipt, bookingId:booking.id, userId:user.id, amount:booking.price, method:b.method || 'Demo Card', status:'Paid', createdAt:new Date().toISOString() };
      payments.push(payment); writeJson(PAYMENTS_FILE,payments);
      booking.paymentStatus='Paid'; booking.receiptId=receipt; writeJson(BOOKINGS_FILE,bookings);
      return json(res,201,payment);
    }
    if (req.method === 'GET' && p === '/api/payments') {
      const user = currentUser(req);
      if (!user) return json(res,401,{error:'Please sign in'});
      return json(res,200,readJson(PAYMENTS_FILE).filter(x=>x.userId===user.id).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)));
    }
    if (p.startsWith('/api/')) return json(res,404,{error:'Not found'});
    if ((req.method === 'GET' || req.method === 'HEAD') && serveStatic(req,res,p)) return;
    if (req.method === 'GET' || req.method === 'HEAD') {
      if (serveStatic(req,res,'/index.html')) return;
    }
    json(res,404,{error:'Not found'});
  } catch (e) {
    if (e instanceof BadRequest) return json(res,400,{error:e.message});
    console.error(e);
    json(res,500,{error:'Something went wrong'});
  }
});

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use. Close the other app using this port, then start CareLens again.`);
    process.exit(1);
  }
  console.error(err);
  process.exit(1);
});

server.listen(PORT, () => {
  console.log(`CareLens is running at http://localhost:${PORT}`);
  console.log('Demo login: demo@carelens.health / CareLens123!');
  console.log('Live Pakistan healthcare locator: OpenStreetMap/Overpass (internet required)');
});
