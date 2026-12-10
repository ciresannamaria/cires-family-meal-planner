const SUPABASE_URL=window.CIRES_SUPABASE_URL, SUPABASE_KEY=window.CIRES_SUPABASE_PUBLISHABLE_KEY;
const db=window.supabase?.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,storage:window.localStorage}});
const DAYS=["Saturday","Sunday","Monday","Tuesday","Wednesday","Thursday","Friday"],SLOTS=["Breakfast","Lunch","Dinner","Snack","Dessert"],PHOTO_BUCKET="meal-photos";
let plannerWeekStartDay=6,plannerDisplayMode="flexible",shuffleTargetDate=null;
let cycleProfile={usual_period_days:5,average_cycle_days:28},cyclePeriods=[],cycleMonth=new Date(new Date().getFullYear(),new Date().getMonth(),1),user=null,meals=[],planned=[],plannerPeople=[],spiceCards=[],spiceProducts=[],mySpiceBlends=[],mySpiceEditingId=null,mySpiceImageFile=null,spiceProductEditingId=null,spiceProductImageFile=null,spiceEditingId=null,spiceImageFile=null,familyId=null,mealFormSnapshot=null,pendingShareToken=new URLSearchParams(location.search).get('share'),week=startWeek(new Date()),photoFile=null,photoPreview="",signedPhotos={},checked={},ingredientLibrary=[],authMode="login",toastTimer,mealTypeFilter="All",mealAudienceFilter="All";
let nutritionEditingKey=null;
const $=(s,root=document)=>root.querySelector(s), queryAll=(s,root=document)=>[...root.querySelectorAll(s)];
function startWeek(d){let x=new Date(d);x.setHours(12,0,0,0);x.setDate(x.getDate()-((x.getDay()-plannerWeekStartDay+7)%7));return x}
function dateKey(d){return[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-")}
function dayDate(i){let d=new Date(week);d.setDate(d.getDate()+i);return d}
function weekRangeText(){return DAYS[(plannerWeekStartDay+6)%7]===undefined?"":new Date(2026,0,plannerWeekStartDay+4).toLocaleDateString("en-US",{weekday:"long"})+" – "+new Date(2026,0,plannerWeekStartDay+10).toLocaleDateString("en-US",{weekday:"long"})}
function id(){return"m"+Date.now().toString(36)+Math.random().toString(36).slice(2,7)}
function esc(x=""){return String(x).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function toast(s){let t=$("#toast");t.textContent=s;t.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove("show"),2600)}
function showAuth(mode="login",message=""){if($("#shared-screen"))$("#shared-screen").hidden=true;authMode="login";$("#auth-screen").hidden=false;$("#app-shell").hidden=true;$("#auth-title").textContent="Welcome back";$("#auth-description").textContent="Sign in to access your meals and weekly plans on all your devices.";$("#auth-submit").textContent="Sign in";$("#auth-password").autocomplete="current-password";$("#auth-message").textContent=message}
const PROFILE_AVATARS=["🌿","🍒","🍓","🍋","🥑","🍊","🫐","🌸","🌻","🐝","🦋","🐱","🐻","🦊","🐼","🐸"];
function profileName(){return user?.user_metadata?.full_name||user?.user_metadata?.name||user?.email?.split("@")[0]||"Your profile"}
function renderProfile(){const avatar=user?.user_metadata?.avatar_emoji||"🌿";$("#profile-toggle").textContent=avatar;$("#profile-avatar-preview")&&($("#profile-avatar-preview").textContent=avatar);$("#profile-name")&&($("#profile-name").textContent=profileName());$("#profile-email")&&($("#profile-email").textContent=user?.email||"");if($("#profile-page-avatar"))$("#profile-page-avatar").textContent=avatar;if($("#profile-page-name"))$("#profile-page-name").textContent=profileName();if($("#profile-page-email"))$("#profile-page-email").textContent=user?.email||"";queryAll("[data-avatar]").forEach(b=>{b.classList.toggle("selected",b.dataset.avatar===avatar);b.setAttribute("aria-pressed",String(b.dataset.avatar===avatar))})}
function showApp(){ $("#auth-screen").hidden=true;if($("#shared-screen"))$("#shared-screen").hidden=true;$("#app-shell").hidden=false;renderProfile(); }
async function authSubmit(e){e.preventDefault();if(!db){$("#auth-message").textContent="The sign-in service could not load. Refresh the page and try again.";return}let email=$("#auth-email").value.trim(),password=$("#auth-password").value;if(!email||!password){$("#auth-message").textContent="Please enter your email and password.";return}let button=$("#auth-submit");button.disabled=true;button.textContent="Signing in…";$("#auth-message").textContent="Connecting securely…";try{const res=await db.auth.signInWithPassword({email,password});if(res.error)throw res.error;user=res.data.user;await enterApp()}catch(err){$("#auth-message").textContent=err.message||"Something went wrong. Please try again."}finally{button.disabled=false;button.textContent="Sign in"}}
async function enterApp(){if(!user)return;plannerWeekStartDay=Number(user.user_metadata?.planner_week_start_day??6);if(![0,1,2,3,4,5,6].includes(plannerWeekStartDay))plannerWeekStartDay=6;plannerDisplayMode=user.user_metadata?.planner_display_mode==="fixed"?"fixed":"flexible";week=startWeek(new Date());showApp();$("#auth-message").textContent="";try{await loadAll();drawAdultNutritionSettings();drawMeals();drawSharedMeals();drawFamilyRecipes();drawPlanner();drawShopping();if(!location.hash)history.replaceState({view:"planner"},"",location.pathname+location.search+"#planner");view(currentView(),false);}catch(err){console.error("Core planner data failed to load:",err);toast("Couldn't load your planner data: "+(err.message||"Please refresh and try again."));return;}const optionalLoads=await Promise.allSettled([loadCycleData(),loadSpiceCards(),loadSpiceProducts(),loadMySpiceBlends()]);if(optionalLoads[0].status==="fulfilled")drawPlanner();else console.warn("Cycle data did not load:",optionalLoads[0].reason);if(optionalLoads[1].status==="fulfilled")drawSpiceCards();else console.warn("Spice cards did not load:",optionalLoads[1].reason);if(optionalLoads[2].status==="fulfilled")drawSpiceProducts();else console.warn("Spice products did not load:",optionalLoads[2].reason);if(optionalLoads[3].status==="fulfilled")drawMySpiceBlends();else console.warn("Homemade spice blends did not load:",optionalLoads[3].reason);if(pendingShareToken){try{await copySharedMeal();}catch(err){console.error("Shared meal could not be copied:",err);toast("Couldn't copy the shared meal: "+err.message);}}}
async function loadAll(){let fm=await db.from("family_members").select("family_id").limit(1).maybeSingle();if(fm.error)throw fm.error;familyId=fm.data?.family_id||null;ingredientLibrary=[];if(familyId){let ir=await db.from("ingredients").select("id,name,category").eq("family_id",familyId).order("name");if(ir.error)throw ir.error;ingredientLibrary=ir.data||[]}let [mr,pr,peopleResult]=await Promise.all([db.from("meals").select("id,owner_id,name,instructions,notes,photo_path,family_id,shared_with_family,meal_types,audience,calories_kcal,protein_g,carbs_g,fat_g,fiber_g,created_by,created_at,is_burner,expires_at,meal_ingredients(id,ingredient_id,name,amount,unit,calories_per_100g,ingredient_group,sort_order)").order("created_at",{ascending:true}),db.from("planned_meals").select("id,meal_id,plan_date,slot,portions,person"),db.from("planner_people").select("person_key,label,sort_order,is_active,person_type,age_years,sex,height_cm,weight_kg,activity_level,nutrition_goal,target_calories_kcal,target_protein_g,target_carbs_g,target_fat_g,target_fiber_g").order("sort_order")]);if(mr.error)throw mr.error;if(pr.error)throw pr.error;if(peopleResult.error)throw peopleResult.error;plannerPeople=peopleResult.data||[];if(!plannerPeople.length){let defaults=[{user_id:user.id,person_key:"me",label:"Your meals",sort_order:0,is_active:true,person_type:"adult"},{user_id:user.id,person_key:"daughter",label:"Daughter’s meals",sort_order:1,is_active:true,person_type:"child"}];let seeded=await db.from("planner_people").insert(defaults).select("person_key,label,sort_order,is_active,person_type,age_years,sex,height_cm,weight_kg,activity_level,nutrition_goal,target_calories_kcal,target_protein_g,target_carbs_g,target_fat_g,target_fiber_g");if(seeded.error)throw seeded.error;plannerPeople=seeded.data||[]}meals=(mr.data||[]).map(m=>({...m,photo:"",ingredients:(m.meal_ingredients||[]).sort((a,b)=>a.sort_order-b.sort_order).map(i=>({id:i.id,ingredientId:i.ingredient_id||"",name:i.name,amount:i.amount===null?"":Number(i.amount),unit:i.unit,caloriesPer100:i.calories_per_100g===null?"":Number(i.calories_per_100g),group:i.ingredient_group}))}));planned=pr.data||[];}
const APP_VIEWS=["planner","meals","shared","family","store-recipes","shopping","spices","books","cycle","food-usage","product-database-ingredients","settings","profile"];function currentView(){let v=location.hash.replace(/^#/,"").toLowerCase();return APP_VIEWS.includes(v)?v:"planner"}function view(v,updateUrl=true){if(!APP_VIEWS.includes(v))v="planner";if(updateUrl&&location.hash!=="#"+v)history.pushState({view:v},"","#"+v);queryAll(".view").forEach(x=>x.classList.toggle("active",x.id==="view-"+v));queryAll("[data-view]").forEach(x=>x.classList.toggle("active",x.dataset.view===v));$("#breadcrumb-current").textContent=v==="planner"?"PLANNER":v==="family"?"FAMILY RECIPES":v==="store-recipes"?"STORE RECIPES":v==="shared"?"SHARED MEALS":v==="meals"?"MEALS":v==="spices"?"SPICES":v==="books"?"BOOKS":v==="cycle"?"MY CYCLE CALENDAR":v==="food-usage"?"FOOD USAGE":v==="product-database-ingredients"?"MANAGE INGREDIENTS":v==="profile"?"PROFILE":v.toUpperCase();if(v==="product-database-ingredients")drawIngredientLibrary();if(v==="cycle")drawCycleCalendar();if(v==="food-usage")drawFoodUsage();if(v==="planner")drawPlanner();if(v==="shopping")drawShopping();if(v==="family")drawFamilyRecipes();if(v==="shared")drawSharedMeals()}

async function loadCycleData(){
 const [p,d]=await Promise.all([db.from("cycle_profiles").select("usual_period_days,average_cycle_days").eq("user_id",user.id).maybeSingle(),db.from("cycle_periods").select("id,start_date").eq("user_id",user.id).order("start_date",{ascending:true})]);
 if(p.error)throw p.error;if(d.error)throw d.error;
 cycleProfile={usual_period_days:p.data?.usual_period_days??5,average_cycle_days:p.data?.average_cycle_days??28};cyclePeriods=d.data||[];
}
function cycleInfoForDate(date){
 if(!cyclePeriods.length)return null;
 const target=new Date(date.getFullYear(),date.getMonth(),date.getDate(),12);
 const starts=cyclePeriods.map(x=>new Date(x.start_date+"T12:00:00")).filter(x=>x<=target);
 if(!starts.length)return null;
 const start=starts[starts.length-1],day=Math.floor((target-start)/86400000)+1,avg=Number(cycleProfile.average_cycle_days||28),periodDays=Number(cycleProfile.usual_period_days||5);
 if(day>avg)return {day,phase:"Period may be later than usual",phaseKey:"late",stale:true};
 const ovulation=Math.min(avg-3,Math.max(periodDays+3,avg-14));
 const premenstrualStart=Math.max(ovulation+2,avg-4);
 let phase,phaseKey,phaseStart,phaseEnd;
 if(day<=periodDays){phase="Menstrual";phaseKey="menstrual";phaseStart=1;phaseEnd=periodDays;}
 else if(day>=premenstrualStart){phase="Premenstrual (estimated)";phaseKey="premenstrual";phaseStart=premenstrualStart;phaseEnd=avg;}
 else if(day>=ovulation-1&&day<=ovulation+1){phase="Ovulatory (estimated)";phaseKey="ovulatory";phaseStart=ovulation-1;phaseEnd=ovulation+1;}
 else if(day<ovulation-1){phase="Follicular";phaseKey="follicular";phaseStart=periodDays+1;phaseEnd=ovulation-2;}
 else{phase="Luteal (estimated)";phaseKey="luteal";phaseStart=ovulation+2;phaseEnd=premenstrualStart-1;}
 phaseStart=Math.max(1,phaseStart);phaseEnd=Math.max(phaseStart,phaseEnd);
 return {day,phase,phaseKey,phaseDay:day-phaseStart+1,phaseLength:phaseEnd-phaseStart+1,period:day<=periodDays,ovulationDay:ovulation};
}
function cycleNoteForDate(date){const info=cycleInfoForDate(date);return info?("Cycle day "+info.day+" · "+info.phase):""}
const CYCLE_GUIDANCE={
 menstrual:{food:"Choose iron-rich foods such as lentils, beans, tofu, lean meat or leafy greens, and pair plant sources with vitamin-C-rich fruit or vegetables. Fish, walnuts and chia seeds provide omega-3 fats; soups and regular fluids can be comforting.",mood:"Some people feel more tired, inward or in need of rest during bleeding, especially if cramps or poor sleep are present. Others feel little mood change. Be guided by how you feel."},
 follicular:{food:"Build meals around protein, whole grains, vegetables and fruit. Yogurt or other fermented foods can add variety, while beans, oats and vegetables provide fibre. There is no need for a special phase-specific diet.",mood:"Energy or motivation may gradually feel higher for some people as the cycle progresses, but this is not universal and may not be noticeable."},
 ovulatory:{food:"Keep meals balanced: colourful vegetables and fruit, whole grains, protein such as eggs, fish, tofu or beans, and enough water. Fibre-rich foods support general digestive health.",mood:"Some people notice more energy or sociability around this estimated window; others notice no change. Calendar estimates cannot confirm ovulation."},
 luteal:{food:"Try regular meals with protein plus slow-release carbohydrates. Nuts, seeds, beans, oats, leafy greens and yogurt provide nutrients including magnesium and calcium. A satisfying snack can help if appetite increases.",mood:"In the later part of the cycle, some people notice changes in appetite, sleep, energy or patience. Tracking your own pattern is more useful than assuming a particular mood."},
 premenstrual:{food:"Keep meals steady and satisfying. Include protein, whole grains, vegetables, fruit and calcium-rich foods such as yogurt or fortified alternatives. Nuts, seeds, chickpeas and leafy greens add magnesium; limit caffeine or very salty foods only if you find they worsen your symptoms.",mood:"PMS-like changes can include irritability, low mood, anxiety, cravings, bloating, breast tenderness or fatigue, but not everyone experiences them. If symptoms are severe or disrupt daily life, discuss them with a healthcare professional."}
};
function openCycleInsights(date){
 const info=cycleInfoForDate(date),dialog=$("#cycle-insight-dialog"),body=$("#cycle-insight-content");
 const formatted=date.toLocaleDateString(undefined,{weekday:"long",month:"long",day:"numeric"});
 if(!info){body.innerHTML='<div class="eyebrow">YOUR CYCLE</div><h2>Cycle stage not available yet</h2><p>Record a period start in your profile calendar to see an estimate for this day.</p><p><button type="button" class="button primary" data-open-cycle-calendar>Open cycle calendar</button></p>';dialog.showModal();return;}
 if(info.stale){body.innerHTML='<div class="eyebrow">YOUR CYCLE</div><h2>Cycle estimate needs updating</h2><p>For '+esc(formatted)+', this date is beyond the average cycle length you entered. Your period may simply be later than usual, so the app will not guess a phase.</p><p><button type="button" class="button primary" data-open-cycle-calendar>Review cycle calendar</button></p>';dialog.showModal();return;}
 const guidance=CYCLE_GUIDANCE[info.phaseKey],stage=info.phaseKey==="menstrual"?"Menstrual phase":info.phaseKey==="follicular"?"Follicular phase":info.phaseKey==="ovulatory"?"Ovulatory window":info.phaseKey==="luteal"?"Luteal phase":"Premenstrual phase";
 body.innerHTML='<div class="eyebrow">CYCLE INSIGHT · '+esc(formatted.toUpperCase())+'</div><h2>'+esc(info.phase)+'</h2><p class="cycle-insight-day">Cycle day '+info.day+' · approximately day '+info.phaseDay+' of this stage (about '+info.phaseLength+' days)</p><div class="cycle-insight-section"><h3>Food ideas</h3><p>'+esc(guidance.food)+'</p></div><div class="cycle-insight-section"><h3>What you might notice</h3><p>'+esc(guidance.mood)+'</p></div><p class="cycle-insight-note">This is an estimate based on your last recorded period start and average cycle length, not a measurement of hormone levels or confirmed ovulation. Cycle lengths and symptoms vary; your own experience may differ.</p>';
 dialog.showModal();
}
async function saveCycleSettings(e){e.preventDefault();const period=Number($("#cycle-period-days").value),avg=Number($("#cycle-average-days").value);if(!Number.isInteger(period)||period<1||period>15||!Number.isInteger(avg)||avg<15||avg>60){toast("Please enter a period length of 1–15 days and cycle length of 15–60 days.");return}const r=await db.from("cycle_profiles").upsert({user_id:user.id,usual_period_days:period,average_cycle_days:avg,updated_at:new Date().toISOString()},{onConflict:"user_id"});if(r.error){toast("Couldn't save settings: "+r.error.message);return}cycleProfile={usual_period_days:period,average_cycle_days:avg};drawCycleCalendar();drawPlanner();toast("Cycle settings saved.");}
async function addCyclePeriod(e){e.preventDefault();const date=$("#cycle-start-date").value;if(!date)return;await saveCyclePeriodDate(date);$("#cycle-start-date").value="";}
async function saveCyclePeriodDate(date){if(cyclePeriods.some(p=>p.start_date===date)){toast("A period start is already recorded for this date.");return false}const r=await db.from("cycle_periods").insert({user_id:user.id,start_date:date});if(r.error){toast("Could not save period date: "+r.error.message);return false}await loadCycleData();drawCycleCalendar();drawPlanner();toast("Period start saved.");return true}
function openCycleDay(date){selectedCycleDate=date;const existing=cyclePeriods.some(p=>p.start_date===date);const formatted=new Date(date+"T12:00:00").toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric",year:"numeric"});$("#cycle-day-dialog-title").textContent=existing?"Period start recorded":"Did your period start?";$("#cycle-day-dialog-text").textContent=existing?"You already recorded a period start for "+formatted+".":"Did your period start on "+formatted+"?";$("#cycle-day-yes").hidden=existing;$("#cycle-day-no").textContent=existing?"Close":"No, not today";$("#cycle-day-dialog").showModal();}

function drawCycleCalendar(){
 $("#cycle-period-days").value=cycleProfile.usual_period_days;$("#cycle-average-days").value=cycleProfile.average_cycle_days;
 const y=cycleMonth.getFullYear(),m=cycleMonth.getMonth(),first=new Date(y,m,1),offset=(first.getDay()+6)%7,days=new Date(y,m+1,0).getDate();
 $("#cycle-month-label").textContent=cycleMonth.toLocaleDateString("en-US",{month:"long",year:"numeric"});
 const heads=["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map(x=>'<div class="cycle-weekday">'+x+'</div>').join("");
 const cells=Array.from({length:offset},()=>'<div class="cycle-day empty"></div>');
 for(let n=1;n<=days;n++){const d=new Date(y,m,n),info=cycleInfoForDate(d),today=dateKey(d)===dateKey(new Date());let cls=info?(info.period?"period":info.phase.startsWith("Follicular")?"follicular":info.phase.startsWith("Ovulatory")?"ovulatory":info.phase.startsWith("Luteal")?"luteal":""):"";cells.push('<button type="button" class="cycle-day '+cls+(today?" today":"")+'" data-cycle-date="'+dateKey(d)+'" aria-label="Select '+d.toLocaleDateString("en-US",{month:"long",day:"numeric",year:"numeric"})+'"><strong>'+n+'</strong>'+(info?'<small>Day '+info.day+'</small>':'<small>＋ Add period</small>')+'</button>')}
 $("#cycle-calendar-grid").innerHTML=heads+cells.join("");
 const now=cycleInfoForDate(new Date());$("#cycle-status").innerHTML=now?'<strong>Today: cycle day '+now.day+'</strong><span>'+esc(now.phase)+(now.stale?' — add your latest period start to update the estimate.':"")+'</span>':'Add your first period start date to begin tracking.';
 $("#cycle-period-history").innerHTML=cyclePeriods.length?cyclePeriods.slice().reverse().map(p=>'<div class="cycle-history-row"><span>'+new Date(p.start_date+"T12:00:00").toLocaleDateString("en-US",{month:"long",day:"numeric",year:"numeric"})+'</span><button type="button" data-cycle-delete="'+p.id+'" aria-label="Delete period start">×</button></div>').join(""):'<p>No period dates recorded yet.</p>';
}
async function addCyclePeriodFromCalendar(date){const existing=cyclePeriods.find(p=>p.start_date===date);const pretty=new Date(date+"T12:00:00").toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric",year:"numeric"});if(existing){toast("A period start is already recorded for "+pretty+".");return}if(!confirm("Did your period start on "+pretty+"?"))return;const r=await db.from("cycle_periods").insert({user_id:user.id,start_date:date});if(r.error){toast("Couldn't save period date: "+r.error.message);return}await loadCycleData();drawCycleCalendar();drawPlanner();toast("Period start saved for "+pretty+".");}
async function deleteCyclePeriod(id){if(!confirm("Delete this period start date?"))return;const r=await db.from("cycle_periods").delete().eq("id",id);if(r.error){toast(r.error.message);return}await loadCycleData();drawCycleCalendar();drawPlanner();toast("Period date deleted.");}

let mealPhotoObserver=null;
function mealPhotoUrl(mealId){const entry=signedPhotos[mealId];return entry&&entry.expiresAt>Date.now()+60000?entry.url:null}
async function loadMealPhoto(image){const id=image.dataset.mealPhotoId;if(!id||image.dataset.loading==="true")return;const meal=meals.find(m=>m.id===id);if(!meal?.photo_path)return;const cached=mealPhotoUrl(id);if(cached){image.src=cached;image.removeAttribute("data-photo-pending");return}image.dataset.loading="true";try{let entry=signedPhotos[id];if(entry?.promise){const result=await entry.promise;if(result.error)throw result.error;entry={url:result.data.signedUrl,expiresAt:Date.now()+3500000};signedPhotos[id]=entry}else if(!entry||entry.expiresAt<=Date.now()+60000){const promise=db.storage.from(PHOTO_BUCKET).createSignedUrl(meal.photo_path,3600);signedPhotos[id]={promise,expiresAt:0};const result=await promise;if(result.error)throw result.error;entry={url:result.data.signedUrl,expiresAt:Date.now()+3500000};signedPhotos[id]=entry}image.src=entry.url;image.removeAttribute("data-photo-pending")}catch(error){delete signedPhotos[id];console.warn("Meal photo could not be loaded",error);image.dataset.photoError="true"}finally{delete image.dataset.loading}}
function watchMealPhotos(root=document){const images=root.querySelectorAll("img[data-photo-pending]");if(!images.length)return;if(!("IntersectionObserver" in window)){images.forEach(image=>loadMealPhoto(image));return}if(!mealPhotoObserver)mealPhotoObserver=new IntersectionObserver(entries=>{entries.forEach(entry=>{if(entry.isIntersecting){mealPhotoObserver.unobserve(entry.target);loadMealPhoto(entry.target)}})},{rootMargin:"250px 0px"});images.forEach(image=>mealPhotoObserver.observe(image))}
function img(m){if(!m.photo_path)return '<div class="image-placeholder">✳</div>';const cached=mealPhotoUrl(m.id);return '<img '+(cached?'src="'+cached+'"':'data-photo-pending="true" data-meal-photo-id="'+m.id+'"')+' loading="lazy" decoding="async" alt="'+esc(m.name)+'">'}
function summary(m){return(m.ingredients||[]).slice(0,4).map(x=>x.name).filter(Boolean).join(" · ")||"Recipe details"}
function nutritionSummary(m){let values=[["calories_kcal","kcal"],["protein_g","g protein"],["carbs_g","g carbs"],["fat_g","g fat"],["fiber_g","g fibre"]].filter(([key])=>m[key]!==null&&m[key]!==undefined&&m[key]!=="");return values.length?'<div class="meal-nutrition">'+values.map(([key,label])=>'<span>'+esc(Number(m[key]).toLocaleString(undefined,{maximumFractionDigits:1}))+' '+label+'</span>').join('<span class="nutrition-separator">·</span>')+'</div>':""}
function nutritionDetail(m){let values=[["calories_kcal","Calories","kcal"],["protein_g","Protein","g"],["carbs_g","Carbs","g"],["fat_g","Fat","g"],["fiber_g","Fibre","g"]].filter(([key])=>m[key]!==null&&m[key]!==undefined&&m[key]!=="");return values.length?'<section class="detail-nutrition"><h3>Nutrition</h3><div class="nutrition-summary-grid">'+values.map(([key,label,unit])=>'<div class="nutrition-summary-item"><strong>'+esc(Number(m[key]).toLocaleString(undefined,{maximumFractionDigits:1}))+'</strong><span>'+label+' · '+unit+'</span></div>').join("")+'</div><p class="nutrition-note">Nutrition values for the whole recipe</p></section>':""}
function mealCards(items){return items.map(m=>'<article class="meal-card" data-meal="'+m.id+'" tabindex="0" role="button" aria-label="Open recipe: '+esc(m.name)+'"><div class="meal-image">'+img(m)+(m.family_id?'<span class="family-recipe-badge">Family Heritage Recipe</span>':"")+'</div><div class="meal-card-body"><h3>'+esc(m.name)+'</h3>'+(m.is_burner?'<div class="meal-type-tags"><span class="meal-type-tag burner-meal-tag">🔥 Burner meal</span></div>':"")+nutritionSummary(m)+((m.meal_types||[]).length?'<div class="meal-type-tags">'+m.meal_types.map(t=>'<span class="meal-type-tag">'+esc(t)+'</span>').join("")+'</div>':"")+'</div></article>').join("")}
function drawMealTypeFilters(){queryAll("[data-meal-filter]").forEach(b=>{let active=b.dataset.mealFilter===mealTypeFilter;b.classList.toggle("active",active);b.setAttribute("aria-pressed",String(active))});queryAll("[data-meal-audience-filter]").forEach(b=>{let active=b.dataset.mealAudienceFilter===mealAudienceFilter;b.classList.toggle("active",active);b.setAttribute("aria-pressed",String(active))})}
function mealTypeMatches(m){const audience=String(m.audience||"everyone").toLowerCase();const audienceMatches=mealAudienceFilter==="All"||(mealAudienceFilter==="Adults"?(audience==="adults"||audience==="everyone"):(audience==="children"||audience==="everyone"));return (mealTypeFilter==="All"||(m.meal_types||[]).includes(mealTypeFilter))&&audienceMatches}
function drawMeals(){let myMeals=meals.filter(m=>m.owner_id===user.id),q=$("#meal-search").value.toLowerCase().trim(),items=myMeals.filter(m=>mealTypeMatches(m)&&(m.name+" "+summary(m)).toLowerCase().includes(q)).sort((a,b)=>new Date(b.created_at||0)-new Date(a.created_at||0));$("#meal-count").textContent=myMeals.length;$("#meal-results").textContent=items.length+" meals";$("#meal-grid").innerHTML=mealCards(items);$("#meal-empty").classList.toggle("show",!myMeals.length);$("#meal-grid").style.display=items.length?"grid":"none";if(myMeals.length&&!items.length){$("#meal-grid").innerHTML='<div class="shopping-empty">No meals found.</div>';$("#meal-grid").style.display="block"}drawMealTypeFilters();watchMealPhotos($("#meal-grid"))}
function drawSharedMeals(){let sharedMeals=meals.filter(m=>m.shared_with_family),items=sharedMeals.filter(mealTypeMatches);if($("#shared-count"))$("#shared-count").textContent=sharedMeals.length;$("#shared-results").textContent=items.length+" shared meals";$("#shared-grid").innerHTML=mealCards(items);$("#shared-empty").classList.toggle("show",!sharedMeals.length);$("#shared-grid").style.display=items.length?"grid":"none";if(sharedMeals.length&&!items.length){$("#shared-grid").innerHTML='<div class="shopping-empty">No shared meals in this category.</div>';$("#shared-grid").style.display="block"}drawMealTypeFilters();watchMealPhotos($("#shared-grid"))}
function drawFamilyRecipes(){let familyMeals=meals.filter(m=>m.family_id),items=familyMeals.filter(mealTypeMatches);if($("#family-count"))$("#family-count").textContent=familyMeals.length;$("#family-results").textContent=items.length+" family recipes";$("#family-grid").innerHTML=mealCards(items);$("#family-empty").classList.toggle("show",!familyMeals.length);$("#family-grid").style.display=items.length?"grid":"none";if(familyMeals.length&&!items.length){$("#family-grid").innerHTML='<div class="shopping-empty">No family recipes in this category.</div>';$("#family-grid").style.display="block"}drawMealTypeFilters();watchMealPhotos($("#family-grid"))}
function selectedMealTypes(){return queryAll(".meal-type-option input:checked").map(x=>x.value)}
function setMealTypes(types=[]){queryAll(".meal-type-option input").forEach(x=>x.checked=types.includes(x.value))}
function mealFormState(){return JSON.stringify({mealTypes:selectedMealTypes(),audience:$("#meal-audience").value,family:$("#meal-family").checked,shared:$("#meal-shared").checked,calories:$("#meal-calories").value,protein:$("#meal-protein").value,carbs:$("#meal-carbs").value,fat:$("#meal-fat").value,fiber:$("#meal-fiber").value,burner:$("#meal-burner").checked,name:$("#meal-name").value,instructions:$("#meal-instructions").value,ingredients:queryAll(".ingredient-row",$("#ingredient-rows")).map(r=>({name:$(".ing-name",r).value,ingredientId:r.dataset.ingredientId||"",amount:$(".ing-amount",r).value,unit:$(".ing-unit",r).value,caloriesPer100:$(".ing-kcal-per100",r).value})),photo:photoFile?{name:photoFile.name,size:photoFile.size,type:photoFile.type}:null})}
function mealFormDirty(){return mealFormSnapshot!==null&&mealFormState()!==mealFormSnapshot}
function requestMealClose(){if(mealFormDirty()&&!confirm("Discard your unsaved changes? They will be lost."))return;mealFormSnapshot=null;photoFile=null;photoPreview="";$("#meal-dialog").close()}
function ingredientCaloriesFromValues(amountValue,unit,perValue){
 const amount=Number(amountValue),per=Number(perValue),u=String(unit||"g");
 if(String(amountValue??"").trim()===""||!Number.isFinite(amount)||amount<=0||String(perValue??"").trim()===""||!Number.isFinite(per)||per<0)return null;
 if(u==="g")return amount*per/100;
 if(u==="kg")return amount*1000*per/100;
 if(u==="mg")return amount*per/100000;
 if(u==="ml")return amount*per/100;
 if(u==="l")return amount*1000*per/100;
 if(["piece","tbsp","tsp","pinch"].includes(u))return amount*per;
 return null;
}
function ingredientCalories(row){return ingredientCaloriesFromValues($(".ing-amount",row).value,$(".ing-unit",row).value,$(".ing-kcal-per100",row).value)}
function recipeCaloriesFromIngredients(rows){
 const named=rows.filter(i=>String(i.name||"").trim());
 if(!named.length)return {total:null,known:0,count:0,complete:false};
 const values=named.map(i=>ingredientCaloriesFromValues(i.amount,i.unit,i.caloriesPer100??i.calories_per_100g));
 const known=values.filter(v=>v!==null);
 return {total:known.length?Math.round(known.reduce((a,b)=>a+b,0)*10)/10:null,known:known.length,count:named.length,complete:known.length===named.length};
}
function calculateRecipeCalories(){return recipeCaloriesFromIngredients(queryAll(".ingredient-row",$("#ingredient-rows")).map(r=>({name:$(".ing-name",r).value,amount:$(".ing-amount",r).value,unit:$(".ing-unit",r).value,caloriesPer100:$(".ing-kcal-per100",r).value})))}
function ingredientCalorieBasis(unit){return ["g","kg","mg"].includes(unit)?"kcal / 100 g":["ml","l"].includes(unit)?"kcal / 100 ml":"kcal / "+(unit||"unit")}
function updateIngredientBasis(row){const input=$(".ing-kcal-per100",row);if(input)input.placeholder=ingredientCalorieBasis($(".ing-unit",row).value)}
function updateIngredientCalories(row){let value=ingredientCalories(row);$(".ing-kcal-value",row).textContent=value===null?"—":Math.round(value*10)/10+" kcal";updateRecipeCalories()}
function updateRecipeCalories(){let field=$("#meal-calories");if(!field)return;let result=calculateRecipeCalories(),display=$("#ingredient-calorie-total");if(display)display.textContent=result.total===null?"—":result.total.toFixed(1)+" kcal calculated · "+result.known+"/"+result.count+" ingredients"+(result.complete?"":" · incomplete");if(result.complete)field.value=result.total}
function closeIngredientSuggestions(row){const box=$(".ing-suggestions",row);if(box){box.hidden=true;box.innerHTML=""}}
function showIngredientSuggestions(row){const input=$(".ing-name",row),box=$(".ing-suggestions",row),query=input.value.trim().toLocaleLowerCase();if(!query){closeIngredientSuggestions(row);return}const matches=ingredientLibrary.filter(item=>item.name.toLocaleLowerCase().includes(query)).slice(0,7);if(!matches.length){closeIngredientSuggestions(row);return}box.innerHTML=matches.map(item=>'<button type="button" class="ing-suggestion" data-ingredient-id="'+esc(item.id)+'" data-ingredient-name="'+esc(item.name)+'"><strong>'+esc(item.name)+'</strong>'+(item.category?'<small>'+esc(item.category)+'</small>':'')+'</button>').join("");box.hidden=false}
async function resolveIngredientId(name,selectedId=""){
 if(selectedId)return selectedId;
 if(!familyId)throw new Error("Your ingredient library is not available. Please refresh and try again.");
 const normalized=name.trim().toLocaleLowerCase();
 const existing=ingredientLibrary.find(x=>x.name.trim().toLocaleLowerCase()===normalized);
 if(existing)return existing.id;
 const lookup=await db.from("ingredients").select("id,name,category").eq("family_id",familyId).ilike("name",name.trim()).limit(1).maybeSingle();
 if(lookup.error)throw lookup.error;
 if(lookup.data){ingredientLibrary.push(lookup.data);return lookup.data.id;}
 const created=await db.from("ingredients").insert({family_id:familyId,name:name.trim()}).select("id,name,category").single();
 if(created.error){
  if(created.error.code==="23505"){
   const retry=await db.from("ingredients").select("id,name,category").eq("family_id",familyId).ilike("name",name.trim()).limit(1).maybeSingle();
   if(!retry.error&&retry.data){ingredientLibrary.push(retry.data);return retry.data.id;}
  }
  throw created.error;
 }
 ingredientLibrary.push(created.data);
 return created.data.id;
}
const INGREDIENT_CATEGORIES=["Bakery & Bread","Canned & Jarred","Dairy & Eggs","Fish & Seafood","Fruit & Vegetables","Meat & Poultry","Nuts, Seeds & Spreads","Oils, Sauces & Condiments","Other","Pasta, Rice & Grains","Spices & Seasonings"];
function drawIngredientLibrary(){const box=$("#ingredient-library-list");if(!box)return;const term=($("#ingredient-library-search")?.value||"").trim().toLocaleLowerCase();const items=ingredientLibrary.filter(x=>!term||x.name.toLocaleLowerCase().includes(term)||(x.category||"").toLocaleLowerCase().includes(term)).sort((a,b)=>a.name.localeCompare(b.name));$("#ingredient-library-count").textContent=ingredientLibrary.length+" foods in your shared database";box.innerHTML=items.length?items.map(x=>'<div class="ingredient-library-row"><div><strong>'+esc(x.name)+'</strong><small>'+esc(x.category||"Uncategorised")+'</small></div><div class="ingredient-library-actions"><button type="button" class="text-button" data-library-edit="'+esc(x.id)+'">Edit</button><button type="button" class="text-button danger" data-library-delete="'+esc(x.id)+'">Delete</button></div></div>').join(""):'<div class="shopping-empty">No foods found. Add one using the form above.</div>'}
async function addLibraryIngredient(e){e.preventDefault();const name=$("#library-food-name").value.trim(),category=$("#library-food-category").value;if(!name)return;if(!familyId){toast("Your shared family database is not available.");return}if(ingredientLibrary.some(x=>x.name.trim().toLocaleLowerCase()===name.toLocaleLowerCase())){toast("This food is already in your shared database.");return}const button=$("#library-food-add");button.disabled=true;try{const result=await db.from("ingredients").insert({family_id:familyId,name,category:category||null}).select("id,name,category").single();if(result.error)throw result.error;ingredientLibrary.push(result.data);$("#library-food-name").value="";$("#library-food-category").value="";drawIngredientLibrary();toast("Food added to the shared database.")}catch(err){toast("Couldn't add this food: "+err.message)}finally{button.disabled=false}}
async function editLibraryIngredient(id){const item=ingredientLibrary.find(x=>x.id===id);if(!item)return;const name=prompt("Food name:",item.name);if(name===null)return;const clean=name.trim();if(!clean){toast("Food name cannot be empty.");return}const category=prompt("Category (choose one): "+INGREDIENT_CATEGORIES.join(", "),item.category||"");if(category===null)return;const cleanCategory=category.trim();if(ingredientLibrary.some(x=>x.id!==id&&x.name.trim().toLocaleLowerCase()===clean.toLocaleLowerCase())){toast("Another food with this name already exists.");return}const finalCategory=INGREDIENT_CATEGORIES.includes(cleanCategory)?cleanCategory:null;const result=await db.from("ingredients").update({name:clean,category:finalCategory,updated_at:new Date().toISOString()}).eq("id",id).eq("family_id",familyId);if(result.error){toast("Couldn't update this food: "+result.error.message);return}item.name=clean;item.category=finalCategory;drawIngredientLibrary();toast("Shared food updated.")}
async function deleteLibraryIngredient(id){const item=ingredientLibrary.find(x=>x.id===id);if(!item)return;if(!confirm('Delete "'+item.name+'" from the shared food database? Foods used in saved recipes cannot be deleted.'))return;const result=await db.from("ingredients").delete().eq("id",id).eq("family_id",familyId);if(result.error){toast("This food may be used in a recipe and cannot be deleted. "+result.error.message);return}ingredientLibrary=ingredientLibrary.filter(x=>x.id!==id);drawIngredientLibrary();toast("Food deleted from the shared database.")}
function ingredientRow(i={}){let r=document.createElement("div");r.className="ingredient-row";r.dataset.ingredientId=i.ingredientId||"";r.innerHTML='<div class="ing-name-wrap"><input class="ing-name" placeholder="Ingredient" autocomplete="off" value="'+esc(i.name||"")+'"><div class="ing-suggestions" hidden></div></div><input class="ing-amount" type="number" min="0" step="any" placeholder="Qty" value="'+esc(i.amount??"")+'"><select class="ing-unit">'+["g","kg","ml","l","piece","tbsp","tsp","pinch"].map(u=>'<option '+(u===(i.unit||"g")?"selected":"")+'>'+u+'</option>').join("")+'</select><div class="ing-calories"><strong class="ing-kcal-value">—</strong><input class="ing-kcal-per100" type="number" min="0" step="any" inputmode="decimal" placeholder="kcal / 100 g" value="'+esc(i.caloriesPer100??"")+'"></div><button type="button" aria-label="Remove ingredient">×</button>';const nameInput=r.querySelector(".ing-name");nameInput.addEventListener("input",()=>{r.dataset.ingredientId="";updateIngredientCalories(r);showIngredientSuggestions(r)});nameInput.addEventListener("focus",()=>showIngredientSuggestions(r));nameInput.addEventListener("blur",()=>setTimeout(()=>closeIngredientSuggestions(r),150));r.querySelector(".ing-suggestions").addEventListener("mousedown",e=>{const option=e.target.closest("[data-ingredient-id]");if(!option)return;e.preventDefault();nameInput.value=option.dataset.ingredientName;r.dataset.ingredientId=option.dataset.ingredientId;closeIngredientSuggestions(r);updateIngredientCalories(r)});r.querySelector(".ing-amount").addEventListener("input",()=>updateIngredientCalories(r));r.querySelector(".ing-unit").addEventListener("change",()=>{updateIngredientBasis(r);updateIngredientCalories(r)});r.querySelector(".ing-kcal-per100").addEventListener("input",()=>updateIngredientCalories(r));r.querySelector("button").onclick=()=>{r.remove();updateRecipeCalories()};$("#ingredient-rows").append(r);updateIngredientBasis(r);updateIngredientCalories(r)}
function openForm(m){$("#meal-form").reset();$("#meal-id").value=m?.id||"";$("#meal-burner").checked=!!m?.is_burner;$("#meal-dialog-title").textContent=m?"Edit meal":"Add a meal";$("#meal-family").checked=!!m?.family_id;$("#meal-shared").checked=m?!!m.shared_with_family:true;$("#meal-audience").value=m?.audience||(String(m?.name||"").startsWith("👧")?"children":"everyone");setMealTypes(m?.meal_types||[]);$("#meal-calories").value=m?.calories_kcal??"";$("#meal-protein").value=m?.protein_g??"";$("#meal-carbs").value=m?.carbs_g??"";$("#meal-fat").value=m?.fat_g??"";$("#meal-fiber").value=m?.fiber_g??"";$("#meal-name").value=m?.name||"";$("#meal-instructions").value=m?.instructions||"";photoFile=null;photoPreview=m?.photo||"";$("#photo-preview").innerHTML=photoPreview?'<img src="'+photoPreview+'" alt="Preview">':"";$("#ingredient-rows").innerHTML="";(m?.ingredients?.length?m.ingredients:[{}]).forEach(ingredientRow);updateRecipeCalories();mealFormSnapshot=mealFormState();$("#meal-dialog").showModal()}
async function compressMealPhoto(file){
  if(file.size>20*1024*1024)throw new Error("This photo is over 20 MB. Please choose a smaller original image.");
  let bitmap;
  try{bitmap=await createImageBitmap(file)}catch(e){throw new Error("This image format isn't supported by your browser. Please choose a JPG, PNG, or WebP photo.")}
  const maxSide=1600,scale=Math.min(1,maxSide/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const ctx=canvas.getContext("2d",{alpha:false});ctx.fillStyle="#ffffff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();
  const encode=(type,quality)=>new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error("The browser couldn't optimize this photo.")),type,quality));
  let type="image/webp",blob;
  try{blob=await encode(type,.82)}catch(e){type="image/jpeg";blob=await encode(type,.84)}
  if(!blob||blob.size>4.7*1024*1024){type="image/jpeg";blob=await encode(type,.72)}
  if(!blob||blob.size>4.9*1024*1024)throw new Error("This photo is still too large after compression. Please choose another image.");
  return blob;
}
async function saveMeal(e){
 e.preventDefault();
 const name=$("#meal-name").value.trim();
 if(!name)return;
 const button=$("#save-meal-button");
 button.disabled=true;button.textContent="Saving…";
 let newlyCreatedMealId=null;
 try{
  const mid=$("#meal-id").value,old=meals.find(m=>m.id===mid);
  const isFamily=$("#meal-family").checked,isShared=$("#meal-shared").checked,is_burner=$("#meal-burner").checked;
  const meal_types=selectedMealTypes(),audience=$("#meal-audience").value;
  const calculatedCalories=calculateRecipeCalories();
  const calories_kcal=calculatedCalories.complete?calculatedCalories.total:($("#meal-calories").value.trim()===""?(old?.calories_kcal??null):Number($("#meal-calories").value));
  const protein_g=$("#meal-protein").value.trim()===""?null:Number($("#meal-protein").value);
  const fiber_g=$("#meal-fiber").value.trim()===""?null:Number($("#meal-fiber").value);const carbs_g=$("#meal-carbs").value.trim()===""?null:Number($("#meal-carbs").value);const fat_g=$("#meal-fat").value.trim()===""?null:Number($("#meal-fat").value);
  if(isFamily&&!familyId)throw new Error("Cires Family membership is not available for this account.");
  const ingredientInputs=queryAll(".ingredient-row",$("#ingredient-rows")).map((r,i)=>({
   name:$(".ing-name",r).value.trim(),selectedId:r.dataset.ingredientId||"",
   amount:$(".ing-amount",r).value===""?null:Number($(".ing-amount",r).value),
   unit:$(".ing-unit",r).value,
   calories_per_100g:$(".ing-kcal-per100",r).value.trim()===""?null:Number($(".ing-kcal-per100",r).value),
   ingredient_group:"",sort_order:i
  })).filter(i=>i.name);
  button.textContent="Checking ingredients…";
  const ingredients=[];
  for(const item of ingredientInputs){
   const ingredient_id=await resolveIngredientId(item.name,item.selectedId);
   ingredients.push({meal_id:null,owner_id:user.id,ingredient_id,name:item.name,amount:item.amount,unit:item.unit,calories_per_100g:item.calories_per_100g,ingredient_group:item.ingredient_group,sort_order:item.sort_order});
  }
  let mealId=old?.id;
  let photo_path=old?.photo_path||null;
  const expires_at=is_burner?(old?.is_burner&&old.expires_at?old.expires_at:new Date(Date.now()+7*24*60*60*1000).toISOString()):null;
  const mealPayload={family_id:isFamily?familyId:null,shared_with_family:isShared,meal_types,audience,calories_kcal,protein_g,carbs_g,fat_g,fiber_g,name,instructions:$("#meal-instructions").value.trim(),is_burner,expires_at};
  if(!mealId){
   const r=await db.from("meals").insert({owner_id:user.id,created_by:user.id,...mealPayload}).select("id").single();
   if(r.error)throw r.error;
   mealId=r.data.id;newlyCreatedMealId=mealId;
  }else{
   const r=await db.from("meals").update({...mealPayload,updated_at:new Date().toISOString()}).eq("id",mealId);
   if(r.error)throw r.error;
  }
  if(photoFile||(old&&isFamily&&!old.family_id&&photo_path)){
   let sourceFile=photoFile;
   if(!sourceFile&&old?.photo){
    button.textContent="Preparing shared photo…";
    const response=await fetch(old.photo);
    if(!response.ok)throw new Error("Could not prepare this photo for family sharing.");
    const blob=await response.blob();sourceFile=new File([blob],old.name+".jpg",{type:blob.type||"image/jpeg"});
   }
   button.textContent="Optimizing photo…";
   const optimized=await compressMealPhoto(sourceFile);
   const ext=optimized.type==="image/webp"?"webp":"jpg";
   button.textContent="Uploading photo…";
   const path=(isFamily?"family/"+familyId:user.id)+"/"+mealId+"-"+Date.now()+"."+ext;
   const up=await db.storage.from(PHOTO_BUCKET).upload(path,optimized,{upsert:true,contentType:optimized.type});
   if(up.error)throw up.error;
   const previousPhotoPath=photo_path;
   const u=await db.from("meals").update({photo_path:path}).eq("id",mealId);
   if(u.error){await db.storage.from(PHOTO_BUCKET).remove([path]);throw u.error}
   photo_path=path;
   delete signedPhotos[mealId];
   if(previousPhotoPath&&previousPhotoPath!==path){const removed=await db.storage.from(PHOTO_BUCKET).remove([previousPhotoPath]);if(removed.error)console.warn("Old meal photo could not be removed:",removed.error)}
  }
  const oldIngredientIds=(old?.ingredients||[]).map(i=>i.id).filter(Boolean);
  if(oldIngredientIds.length){
   button.textContent="Updating ingredients…";
   const del=await db.from("meal_ingredients").delete().in("id",oldIngredientIds);
   if(del.error)throw del.error;
  }
  const rows=ingredients.map(item=>({...item,meal_id:mealId}));
  if(rows.length){
   button.textContent="Saving ingredients…";
   const ins=await db.from("meal_ingredients").insert(rows);
   if(ins.error)throw ins.error;
  }
  newlyCreatedMealId=null;
  mealFormSnapshot=null;$("#meal-dialog").close();
  await loadAll();drawMeals();drawSharedMeals();drawFamilyRecipes();drawPlanner();drawShopping();
  toast(old?"Meal updated":"Meal saved");
 }catch(err){
  if(newlyCreatedMealId){
   const cleanup=await db.from("meals").delete().eq("id",newlyCreatedMealId);
   if(cleanup.error)console.error("Could not roll back incomplete meal:",cleanup.error);
  }
  toast("Couldn't save meal: "+(err.message||"Please try again."));
 }finally{
  button.disabled=false;button.textContent="Save meal";
 }
}
function detail(mid){
let m=meals.find(x=>x.id===mid);if(!m)return;const owns=m.owner_id===user.id,canCopy=!owns&&m.shared_with_family;
$("#detail-content").innerHTML='<div class="detail-photo">'+img(m)+'<button type="button" class="icon-button close-dialog detail-close" aria-label="Close recipe">×</button></div><div class="detail-content">'+(m.is_burner?'<div class="burner-expiry-note">🔥 Burner meal · scheduled for deletion '+(m.expires_at?new Date(m.expires_at).toLocaleDateString():"in 7 days")+'</div>':"")+'<div class="eyebrow">'+(m.family_id?"CIRES FAMILY · FAMILY HERITAGE RECIPE":canCopy?"SHARED WITH YOU":"YOUR RECIPE")+'</div><h2>'+esc(m.name)+'</h2><div class="detail-actions"><button class="button primary" id="detail-add">＋ Add to planner</button>'+(owns?'<button class="button light" id="detail-share">↗ Share link</button><button class="button light" id="detail-edit">Edit meal</button><button class="button light" id="detail-delete">Delete</button>':canCopy?'<button class="button light" id="detail-copy">＋ Add to My Meals</button>':'')+'</div><h3>Ingredients</h3><div class="detail-ingredients">'+(m.ingredients||[]).map(i=>{let kcal=ingredientCaloriesFromValues(i.amount,i.unit,i.calories_per_100g);return '<div class="detail-ingredient"><span>'+esc(i.name)+(kcal!==null?'<small class="detail-ingredient-kcal">'+Math.round(kcal*10)/10+' kcal · '+esc(i.calories_per_100g)+' kcal / 100 g</small>':"")+'</span><strong>'+esc(i.amount)+(i.amount!==""?" ":"")+esc(i.unit)+'</strong></div>'}).join("")+'</div>'+nutritionDetail(m)+'<h3>Preparation</h3><div class="detail-instructions">'+esc(m.instructions||"No preparation instructions added yet.")+'</div>'+'</div><div class="modal-footer"><button class="button light close-dialog">Close</button></div>';
watchMealPhotos($("#detail-content"));
$("#detail-add").onclick=()=>{$("#detail-dialog").close();view("planner");let target=plannerPeople.find(p=>p.is_active&&mealFitsPerson(m,p));if(!target){toast("This recipe is not marked for any active person.");return}pick(null,"Dinner",m.id,target.person_key)};
if(owns){$("#detail-share").onclick=()=>shareMeal(m.id);$("#detail-edit").onclick=()=>{$("#detail-dialog").close();openForm(m)};$("#detail-delete").onclick=async()=>{if(confirm("Delete "+m.name+"?")){let r=await db.from("meals").delete().eq("id",mid);if(r.error){toast(r.error.message);return}meals=meals.filter(x=>x.id!==mid);planned=planned.filter(x=>x.meal_id!==mid);$("#detail-dialog").close();drawMeals();drawSharedMeals();drawFamilyRecipes();drawPlanner();drawShopping();toast("Meal deleted")}}}
if(canCopy)$("#detail-copy").onclick=()=>copyMealToMyMeals(m);$("#detail-dialog").showModal()
}
async function copyMealToMyMeals(m){
const b=$("#detail-copy");if(b){b.disabled=true;b.textContent="Copying…"}
try{const ins=await db.from("meals").insert({owner_id:user.id,created_by:user.id,name:m.name,instructions:m.instructions||"",notes:m.notes||"",meal_types:m.meal_types||[],audience:m.audience||"everyone",calories_kcal:m.calories_kcal,protein_g:m.protein_g,fiber_g:m.fiber_g}).select("id").single();if(ins.error)throw ins.error;
const rows=(m.ingredients||[]).map((i,n)=>({meal_id:ins.data.id,owner_id:user.id,name:i.name,amount:i.amount===""?null:i.amount,unit:i.unit||"g",ingredient_group:i.group||"",sort_order:n}));if(rows.length){const ir=await db.from("meal_ingredients").insert(rows);if(ir.error)throw ir.error}
await loadAll();drawMeals();drawSharedMeals();drawPlanner();drawShopping();$("#detail-dialog").close();toast("A separate copy was added to My Meals. You can edit it freely.")
}catch(err){toast("Couldn't copy this recipe: "+err.message);if(b){b.disabled=false;b.textContent="＋ Add to My Meals"}}
}

async function shareMeal(mid){
  const button=$("#detail-share");if(button){button.disabled=true;button.textContent="Creating link…"}
  try{
    const result=await db.rpc("create_meal_share",{p_meal_id:mid});
    if(result.error)throw result.error;
    const url=new URL(window.location.href);url.search="";url.hash="";url.searchParams.set("share",result.data);
    if(navigator.share){try{await navigator.share({title:"A recipe from Cires Family Meal Planner",url:url.toString()});toast("Share link ready");}catch(e){if(e.name!=="AbortError")throw e;}}
    else if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(url.toString());toast("Recipe link copied. Send it to your sister!");}
    else{prompt("Copy this recipe link:",url.toString());}
  }catch(err){toast("Couldn't create share link: "+(err.message||"Please try again."))}
  finally{if(button){button.disabled=false;button.textContent="↗ Share meal"}}
}
function showSharedError(message){$("#shared-content").innerHTML='<div class="shared-error"><div class="eyebrow">CIRES FAMILY MEAL PLANNER</div><h1>Recipe unavailable</h1><p>'+esc(message)+'</p><a class="button light" href="'+esc(location.pathname)+'">Open meal planner</a></div>'}
async function openSharedMeal(){
  $("#auth-screen").hidden=true;$("#app-shell").hidden=true;$("#shared-screen").hidden=false;
  $("#shared-content").innerHTML='<div class="shared-loading">Opening shared recipe…</div>';
  try{
    const result=await db.rpc("get_shared_meal",{p_token:pendingShareToken});
    if(result.error)throw result.error;
    const m=result.data;if(!m)throw new Error("This link may have expired or been turned off by its owner.");
    let sharedPhotoUrl="";try{const photoResult=await db.functions.invoke("get-shared-meal-photo",{body:{token:pendingShareToken}});sharedPhotoUrl=photoResult.data?.photoUrl||"";}catch(e){console.warn("Shared recipe photo could not be loaded",e);}
    const sharedPhoto=sharedPhotoUrl?'<div class="shared-photo"><img src="'+esc(sharedPhotoUrl)+'" alt="'+esc(m.name)+'"></div>':"";
    const ingredients=(m.ingredients||[]).map(i=>{let unit=i.unit||"g",kcal=ingredientCaloriesFromValues(i.amount,unit,i.calories_per_100g);return '<div class="detail-ingredient"><span>'+esc(i.name)+(kcal!==null?'<small class="detail-ingredient-kcal">'+Math.round(kcal*10)/10+' kcal</small>':"")+'</span><strong>'+esc(i.amount??"")+(i.amount!==null&&i.amount!==""?" ":"")+esc(unit)+'</strong></div>'}).join("");
    $("#shared-content").innerHTML=sharedPhoto+'<div class="eyebrow">A RECIPE SHARED WITH YOU</div><h1>'+esc(m.name)+'</h1><p class="shared-intro">A recipe from Cires Family Meal Planner</p><h3>Ingredients</h3><div class="detail-ingredients">'+(ingredients||'<p>No ingredients listed.</p>')+'</div>'+nutritionDetail(m)+'<h3>Preparation</h3><div class="detail-instructions">'+esc(m.instructions||"No preparation instructions added yet.")+'</div>'+'<div class="shared-actions"><button class="button primary" id="shared-copy">＋ Add to my meals</button><a class="button light" href="'+esc(location.pathname)+'">Open Cires Family Meal Planner</a></div><p class="shared-status" id="shared-status"></p>';
    $("#shared-copy").onclick=copySharedMeal;
  }catch(err){showSharedError(err.message||"Please check the link and try again.")}
}
async function copySharedMeal(){
  if(!user){showAuth("login","Sign in or create an account to add this recipe to your meals.");return}
  const b=$("#shared-copy"),status=$("#shared-status");if(b){b.disabled=true;b.textContent="Adding…"}
  try{
    const result=await db.rpc("copy_shared_meal",{p_token:pendingShareToken});
    if(result.error)throw result.error;
    if(status)status.textContent="Added to your meal collection. You can now edit your own copy.";
    if(b){b.textContent="✓ Added to my meals";b.disabled=true}
  }catch(err){if(status)status.textContent=err.message||"Couldn't add this recipe.";if(b){b.disabled=false;b.textContent="＋ Add to my meals"}}
}

function dateLabel(){let a=week,b=dayDate(6),o={month:"short",day:"numeric"};return a.toLocaleDateString("en-US",o)+" – "+b.toLocaleDateString("en-US",{...o,year:"numeric"})}
function updateWeekRangeLabels(){const first=new Date(2026,0,4+plannerWeekStartDay);const last=new Date(first);last.setDate(last.getDate()+6);const label=first.toLocaleDateString("en-US",{weekday:"long"})+" – "+last.toLocaleDateString("en-US",{weekday:"long"});$("#planner-week-range").textContent=label;$("#shopping-week-range").textContent=label;$("#planner-week-start").value=String(plannerWeekStartDay);$("#planner-display-mode").value=plannerDisplayMode}
function mealFitsPerson(m,person){let audience=m.audience||"everyone";return audience==="everyone"||(person?.person_type==="adult"&&audience==="adults")||(person?.person_type==="child"&&audience==="children")}
function mealFitsSlot(m,slot){const types=Array.isArray(m.meal_types)?m.meal_types:[];if(!types.length)return false;if(slot==="Snack")return types.includes("Snack")||types.includes("Dessert");return types.includes(slot)}
function calorieSummary(consumed,target){const used=Math.round(consumed),goal=Math.round(Number(target)),remaining=goal-used;return '<span><strong>'+used.toLocaleString("en-US")+' / '+goal.toLocaleString("en-US")+' kcal</strong> · '+(remaining>=0?remaining.toLocaleString("en-US")+' kcal remaining':Math.abs(remaining).toLocaleString("en-US")+' kcal over target')+'</span>'}
function nutritionLine(label,value,target){const amount=Math.round(value*10)/10,goal=Number(target)>0?Number(target):null;return '<span><strong>'+amount.toLocaleString("en-US")+(goal?' / '+Math.round(goal).toLocaleString("en-US"):"")+'</strong> '+label+(goal?' <small>target</small>':"")+"</span>"}
function drawPlanner(){
 $("#week-label").textContent=dateLabel();updateWeekRangeLabels();
 const todayDate=new Date();todayDate.setHours(0,0,0,0);
 const today=dateKey(todayDate),todayIndex=(todayDate.getDay()-plannerWeekStartDay+7)%7;
 const chronological=Array.from({length:7},(_,n)=>n);const selectedDates=chronological.map(i=>({i,key:dateKey(dayDate(i))}));const containsToday=selectedDates.some(x=>x.key===today);const order=plannerDisplayMode==="flexible"&&containsToday?selectedDates.sort((a,b)=>{const rank=x=>x.key===today?0:x.key>today?1:2;return rank(a)-rank(b)||a.i-b.i}).map(x=>x.i):chronological;
 const activePeople=plannerPeople.filter(p=>p.is_active).sort((a,b)=>a.sort_order-b.sort_order);
 $("#week-grid").innerHTML=order.map(i=>{
  const dt=dayDate(i),d=dt.toLocaleDateString("en-US",{weekday:"long"}),dk=dateKey(dt),items=planned.filter(e=>e.plan_date===dk);
  const isToday=dk===today,isPast=dk<today;
  const renderPerson=person=>{
   let rowItems=items.filter(e=>(e.person||"me")===person.person_key),totals={calories:0,protein:0,carbs:0,fat:0,fiber:0},has={calories:false,protein:false,carbs:false,fat:false,fiber:false};
   rowItems.forEach(e=>{let m=meals.find(x=>x.id===e.meal_id);if(!m)return;[["calories_kcal","calories"],["protein_g","protein"],["carbs_g","carbs"],["fat_g","fat"],["fiber_g","fiber"]].forEach(([key,target])=>{if(m[key]!==null&&m[key]!==undefined&&m[key]!==""&&Number.isFinite(Number(m[key]))){totals[target]+=Number(m[key])*Number(e.portions||1);has[target]=true}})});
   let nutrition=(person.target_calories_kcal?calorieSummary(totals.calories,person.target_calories_kcal):has.calories?nutritionLine("kcal",totals.calories,null):"")+(person.target_protein_g?nutritionLine("protein",totals.protein,person.target_protein_g):has.protein?nutritionLine("protein",totals.protein,null):"")+(person.target_carbs_g?nutritionLine("carbs",totals.carbs,person.target_carbs_g):has.carbs?nutritionLine("carbs",totals.carbs,null):"")+(person.target_fat_g?nutritionLine("fat",totals.fat,person.target_fat_g):has.fat?nutritionLine("fat",totals.fat,null):"")+(person.target_fiber_g?nutritionLine("fibre",totals.fiber,person.target_fiber_g):has.fiber?nutritionLine("fibre",totals.fiber,null):"");
   const cycleInfo=person.person_key==="me"?cycleInfoForDate(dt):null;const cycleButton=person.person_key==="me"?(cycleInfo?'<button type="button" class="cycle-insight-trigger cycle-stage-'+esc(cycleInfo.phaseKey||"late")+'" data-cycle-insight="'+dk+'">♡ '+esc(cycleInfo.phase)+' · day '+cycleInfo.day+'</button>':'<button type="button" class="cycle-insight-trigger cycle-stage-empty" data-cycle-insight="'+dk+'">♡ Add cycle info</button>'):"";return '<div class="day-meal-row'+(person.person_type==="child"?" child-row":" adult-row")+'"><div class="meal-row-heading"><div class="person-heading-tools"><strong>'+esc(person.label)+'</strong><small class="person-type-label">'+(person.person_type==="child"?"Child":"Adult")+'</small><span><button class="person-edit" data-person-action="rename" data-person="'+esc(person.person_key)+'" title="Rename person" aria-label="Rename '+esc(person.label)+'">✎</button><button class="person-remove" data-person-action="remove" data-person="'+esc(person.person_key)+'" title="Remove person" aria-label="Remove '+esc(person.label)+'">×</button></span></div>'+(nutrition?'<div class="day-nutrition">'+nutrition+'</div>':"")+cycleButton+'</div><div class="day-slots">'+SLOTS.map(slot=>'<div class="slot" data-day="'+dk+'" data-slot="'+slot+'" data-person="'+esc(person.person_key)+'"><div class="slot-name">'+slot+'</div>'+rowItems.filter(e=>e.slot===slot).map(e=>{let m=meals.find(x=>x.id===e.meal_id);return m?'<div class="planned-meal" data-meal="'+m.id+'" data-entry="'+e.id+'" draggable="true" tabindex="0" role="button" aria-label="Move or open recipe: '+esc(m.name)+'">'+(m.photo_path?'<img class="planned-thumb" '+(mealPhotoUrl(m.id)?'src="'+mealPhotoUrl(m.id)+'"':'data-photo-pending="true" data-meal-photo-id="'+m.id+'"')+' loading="lazy" decoding="async" alt="'+esc(m.name)+'">':"")+'<strong>'+esc(m.name)+'</strong><div class="planned-meal-footer"><small>'+e.portions+' '+(Number(e.portions)===1?"portion":"portions")+'</small><div class="meal-actions"><button data-act="edit" data-entry="'+e.id+'">Edit</button><button data-act="duplicate" data-entry="'+e.id+'" title="Duplicate meal" aria-label="Duplicate meal">⧉</button><button data-act="remove" data-entry="'+e.id+'" title="Remove meal" aria-label="Remove meal">×</button></div></div></div>':""}).join("")+'<button class="add-slot" data-day="'+dk+'" data-slot="'+slot+'" data-person="'+esc(person.person_key)+'">＋ Add</button></div>').join("")+'</div></div>';
  };
  return '<section class="day-column day-'+i+(isToday?" today-day":"")+(isPast?" past-day":"")+'"><div class="day-heading"><div class="day-date"><strong>'+d+'</strong>'+(isToday?'<span class="today-label">Today</span>':"")+'<small>'+dt.toLocaleDateString("en-US",{month:"short",day:"numeric"})+'</small></div><button type="button" class="day-plan-button" data-plan-day="'+dk+'">✦ Plan this day</button></div><div class="day-people">'+activePeople.map(renderPerson).join("")+'</div></section>';
 }).join("");
 watchMealPhotos($("#week-grid"));
}
function nutritionTargets(person){
 const age=Number(person.age_years),weight=Number(person.weight_kg),height=Number(person.height_cm),sex=person.sex;
 if(!age||!weight||!height||!sex||!person.activity_level)return null;
 if(person.person_type==="child"){
  if(age<3||age>18)return null;
  const girls={sedentary:1,light:1.16,moderate:1.31,active:1.56,very_active:1.56},boys={sedentary:1,light:1.13,moderate:1.26,active:1.42,very_active:1.42};
  const pa=(sex==="female"?girls:boys)[person.activity_level]||1;
  const base=sex==="female"?135.3-30.8*age:88.5-61.9*age;
  const kcal=base+pa*((sex==="female"?10:26.7)*weight+(sex==="female"?934:903)*(height/100))+(age<=8?20:25);
  return {bmr:null,calories:Math.max(0,Math.round(kcal/50)*50),protein:null,carbs:null,fat:null,fiber:null};
 }
 const bmr=10*weight+6.25*height-5*age+(sex==="male"?5:-161);
 const factor=({sedentary:1.2,light:1.375,moderate:1.55,active:1.725,very_active:1.9})[person.activity_level]||1.2;
 let calories=bmr*factor;if(person.nutrition_goal==="lose")calories-=300;if(person.nutrition_goal==="gain")calories+=200;calories=Math.round(calories/50)*50;
 const protein=Math.round(weight*(person.nutrition_goal==="gain"?1.8:1.6)),fat=Math.round(calories*.30/9),carbs=Math.max(0,Math.round((calories-protein*4-fat*9)/4)),fiber=sex==="female"?25:38;
 return {bmr:Math.round(bmr),calories,protein,carbs,fat,fiber};
}
function drawAdultNutritionSettings(){
 const root=$("#adult-nutrition-profiles");if(!root)return;
 const people=plannerPeople.filter(p=>p.is_active).slice().sort((a,b)=>a.sort_order-b.sort_order);
 root.innerHTML=people.map(p=>{const calc=nutritionTargets(p),complete=!!calc;const details=complete?(p.person_type==="child"?"Estimated daily need: "+calc.calories+" kcal":"BMR: "+calc.bmr+" kcal · Daily target: "+calc.calories+" kcal"):"Profile not completed";return '<div class="nutrition-profile-row"><div><strong>'+esc(p.label)+' <small class="nutrition-person-type">· '+(p.person_type==="child"?"Child":"Adult")+'</small></strong><small>'+esc(details)+'</small></div><button type="button" class="button light" data-adult-profile="'+esc(p.person_key)+'">'+(complete?"Edit profile":"Set up profile")+'</button></div>'}).join("")||'<p class="settings-hint">Add people to the planner to set up their nutrition profiles.</p>';
}
function editAdultNutritionProfile(key){
 const p=plannerPeople.find(x=>x.person_key===key);if(!p)return;nutritionEditingKey=key;
 $("#nutrition-profile-title").textContent="Nutrition profile · "+p.label;
 $("#nutrition-profile-person-type").textContent=p.person_type==="child"?"Child profile":"Adult profile";
 $("#nutrition-age").value=p.age_years??"";$("#nutrition-sex").value=p.sex||"female";$("#nutrition-height").value=p.height_cm??"";$("#nutrition-weight").value=p.weight_kg??"";$("#nutrition-activity").value=p.activity_level||"moderate";
 $("#nutrition-goal").value=p.person_type==="child"?"maintain":(p.nutrition_goal||"maintain");$("#nutrition-goal-row").hidden=p.person_type==="child";
 $("#nutrition-calorie-target").value=p.target_calories_kcal??"";
 $("#nutrition-calorie-help").textContent=p.person_type==="child"?"Leave blank to use the age-appropriate estimated daily energy requirement. No weight-loss adjustment is applied to children.":"Leave blank to use the calculated daily target.";
 $("#nutrition-profile-error").textContent="";$("#nutrition-profile-dialog").showModal();
}
async function saveNutritionProfile(e){
 e.preventDefault();const p=plannerPeople.find(x=>x.person_key===nutritionEditingKey);if(!p)return;
 const vals={age_years:Number($("#nutrition-age").value),sex:$("#nutrition-sex").value,height_cm:Number($("#nutrition-height").value),weight_kg:Number($("#nutrition-weight").value),activity_level:$("#nutrition-activity").value,nutrition_goal:p.person_type==="child"?"maintain":$("#nutrition-goal").value};
 const error=$("#nutrition-profile-error");
 if(!Number.isInteger(vals.age_years)||vals.age_years<(p.person_type==="child"?3:18)||vals.age_years>120||!["female","male"].includes(vals.sex)||!Number.isFinite(vals.height_cm)||vals.height_cm<50||vals.height_cm>250||!Number.isFinite(vals.weight_kg)||vals.weight_kg<10||vals.weight_kg>350||!["sedentary","light","moderate","active","very_active"].includes(vals.activity_level)||!["maintain","lose","gain"].includes(vals.nutrition_goal)){error.textContent=p.person_type==="child"?"Check the values. Child estimates are supported from age 3 to 18.":"Please check the profile values and try again.";return;}
 const calc=nutritionTargets({...p,...vals});if(!calc){error.textContent="Complete all profile fields to calculate a daily target.";return;}
 const raw=$("#nutrition-calorie-target").value.trim();if(raw!==""&&(!Number.isFinite(Number(raw))||Number(raw)<=0)){error.textContent="Enter a positive calorie target or leave it blank.";return;}
 const payload={...vals,target_calories_kcal:raw===""?calc.calories:Number(raw)};
 if(p.person_type==="adult"){payload.target_protein_g=calc.protein;payload.target_carbs_g=calc.carbs;payload.target_fat_g=calc.fat;payload.target_fiber_g=calc.fiber;}else{payload.target_protein_g=null;payload.target_carbs_g=null;payload.target_fat_g=null;payload.target_fiber_g=null;}
 const button=$("#nutrition-profile-save");button.disabled=true;button.textContent="Saving…";
 try{const r=await db.from("planner_people").update(payload).eq("user_id",user.id).eq("person_key",p.person_key);if(r.error)throw r.error;Object.assign(p,payload);drawAdultNutritionSettings();drawPlanner();$("#nutrition-profile-dialog").close();toast("Nutrition profile saved for "+p.label+".");}catch(err){error.textContent="Could not save profile: "+(err.message||"Please try again.");}finally{button.disabled=false;button.textContent="Save profile";}
}
function openAddPlannerPerson(){const form=$("#add-person-form");form.reset();$("#add-person-error").textContent="";$("#add-person-dialog").showModal();setTimeout(()=>$("#new-person-name").focus(),80)}
async function saveNewPlannerPerson(e){
 e.preventDefault();const label=$("#new-person-name").value.trim(),type=$("#new-person-type").value;
 if(!label){$("#add-person-error").textContent="Please enter a name.";return}
 if(!["adult","child"].includes(type)){$("#add-person-error").textContent="Please choose adult or child.";return}
 const button=$("#save-new-person");button.disabled=true;button.textContent="Adding…";
 try{
  let existing=plannerPeople.find(p=>!p.is_active&&p.label.toLowerCase()===label.toLowerCase());
  if(existing){let r=await db.from("planner_people").update({is_active:true,person_type:type}).eq("user_id",user.id).eq("person_key",existing.person_key);if(r.error)throw r.error;existing.is_active=true;existing.person_type=type;existing.sort_order=plannerPeople.filter(p=>p.is_active).length;drawAdultNutritionSettings();drawPlanner();$("#add-person-dialog").close();toast("Person added again.");return}
  let key="p"+crypto.randomUUID().replace(/-/g,"").slice(0,16),sort_order=plannerPeople.length;
  let r=await db.from("planner_people").insert({user_id:user.id,person_key:key,label,sort_order,is_active:true,person_type:type}).select("person_key,label,sort_order,is_active,person_type,age_years,sex,height_cm,weight_kg,activity_level,nutrition_goal,target_calories_kcal,target_protein_g,target_carbs_g,target_fat_g,target_fiber_g").single();
  if(r.error)throw r.error;plannerPeople.push(r.data);drawAdultNutritionSettings();drawPlanner();$("#add-person-dialog").close();toast(label+" added to your planner.");
 }catch(err){$("#add-person-error").textContent="Could not add this person: "+(err.message||"Please try again.");}
 finally{button.disabled=false;button.textContent="Add person"}
}
async function updatePlannerPerson(key,action){
 let person=plannerPeople.find(p=>p.person_key===key);if(!person)return;
 if(action==="remove"){if(!confirm("Delete "+person.label+" from your planner and Settings? Their nutrition profile and planned meals will be permanently removed."))return;let plannedDelete=await db.from("planned_meals").delete().eq("owner_id",user.id).eq("person",key);if(plannedDelete.error){toast("Could not remove this person’s planned meals: "+plannedDelete.error.message);return}let profileDelete=await db.from("planner_people").delete().eq("user_id",user.id).eq("person_key",key);if(profileDelete.error){await loadAll();drawAdultNutritionSettings();drawPlanner();drawShopping();toast("Planned meals were removed, but the profile could not be deleted: "+profileDelete.error.message);return}plannerPeople=plannerPeople.filter(p=>p.person_key!==key);planned=planned.filter(e=>(e.person||"me")!==key);drawAdultNutritionSettings();drawPlanner();drawShopping();toast(person.label+" deleted from your planner and Settings.");return}
 let label=prompt("Edit this person’s name:",person.label);if(label===null)return;label=label.trim();if(!label){toast("Please enter a name.");return}
 let type=prompt("Is this person an adult or a child? Type adult or child.",person.person_type||"adult");if(type===null)return;type=type.trim().toLowerCase();if(!["adult","child"].includes(type)){toast("Please enter adult or child.");return}
 let r=await db.from("planner_people").update({label,person_type:type}).eq("user_id",user.id).eq("person_key",key);if(r.error){toast(r.error.message);return}person.label=label;person.person_type=type;drawAdultNutritionSettings();drawPlanner();toast("Person updated.");
}
function openShuffleDialog(day=null){
  shuffleTargetDate=day||null;
  const active=plannerPeople.filter(p=>p.is_active).sort((a,b)=>a.sort_order-b.sort_order);
  if(!meals.some(m=>m.owner_id===user.id)){toast("Add some recipes to My Meals first.");view("meals");return}
  if(!active.length){toast("Add at least one person to your planner first.");return}
  const select=$("#shuffle-person");
  select.innerHTML='<option value="everyone">Everyone in my planner</option>'+active.map(p=>'<option value="'+esc(p.person_key)+'">'+esc(p.label)+' · '+(p.person_type==="child"?"Child":"Adult")+'</option>').join("");
  $("#shuffle-dialog").querySelector("h2").textContent=day?"Who are we planning for?":"Who are we planning for?";
  $("#shuffle-description").textContent=day?"Choose who you want to plan meals for on "+new Date(day+"T12:00:00").toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric"})+". Everyone else's plans and the other days will stay untouched.":"Choose who you want to plan meals for. The other people's plans will stay untouched.";
  $("#shuffle-dialog").showModal();
}
async function shuffleWeek(){
  const active=plannerPeople.filter(p=>p.is_active).sort((a,b)=>a.sort_order-b.sort_order);
  const selected=$("#shuffle-person").value||"everyone";
  const targetPeople=selected==="everyone"?active:active.filter(p=>p.person_key===selected);
  if(!targetPeople.length){toast("Choose someone in your planner.");return}
  const ownMeals=meals.filter(m=>m.owner_id===user.id);
  const singleDay=!!shuffleTargetDate;
  const startDate=singleDay?shuffleTargetDate:dateKey(week),endDate=singleDay?shuffleTargetDate:dateKey(dayDate(6));
  const targetKeys=targetPeople.map(p=>p.person_key);
  const counts=new Map(),lastUsed=new Map(),generated=[],days=singleDay?[shuffleTargetDate]:Array.from({length:7},(_,i)=>dateKey(dayDate(i)));
  for(let dayIndex=0;dayIndex<days.length;dayIndex++){
    const usedToday=new Set();
    for(const person of targetPeople)for(const slot of ["Breakfast","Lunch","Dinner"]){
      let candidates=ownMeals.filter(m=>mealFitsSlot(m,slot)&&mealFitsPerson(m,person));
      if(!candidates.length)continue;
      let available=candidates.filter(m=>!usedToday.has(m.id));if(!available.length)available=candidates;
      const ranked=available.map(m=>{const key=person.person_key+"|"+slot+"|"+m.id,uses=counts.get(key)||0,last=lastUsed.get(key),recentPenalty=last===dayIndex-1?1.25:0;return{m,score:uses*2+recentPenalty+Math.random()*1.2}}).sort((x,y)=>x.score-y.score);
      const chosen=ranked[0].m,key=person.person_key+"|"+slot+"|"+chosen.id;
      generated.push({owner_id:user.id,meal_id:chosen.id,plan_date:days[dayIndex],slot,portions:1,person:person.person_key});
      counts.set(key,(counts.get(key)||0)+1);lastUsed.set(key,dayIndex);usedToday.add(chosen.id);
    }
  }
  if(!generated.length){toast("No suitable breakfast, lunch, dinner, or snack recipes were found for this selection.");return}
  const label=selected==="everyone"?"everyone":targetPeople[0].label;
  const dayLabel=singleDay?new Date(shuffleTargetDate+"T12:00:00").toLocaleDateString("en-US",{weekday:"long"}):"this week";
  const question=singleDay?"Generate a new plan for "+dayLabel+" for "+label+"? Only their existing meals for "+dayLabel+" will be replaced.":"Generate a new week for "+label+"? Only their existing meals for this week will be replaced.";
  if(!confirm(question))return;
  const button=$("#shuffle-generate");button.disabled=true;button.textContent="Creating…";
  try{
    const inserted=await db.from("planned_meals").insert(generated).select("id,meal_id,plan_date,slot,portions,person");if(inserted.error)throw inserted.error;
    const oldDelete=await db.from("planned_meals").delete().eq("owner_id",user.id).gte("plan_date",startDate).lte("plan_date",endDate).in("person",targetKeys).neq("slot","Snack").not("id","in","("+inserted.data.map(x=>x.id).join(",")+")");
    if(oldDelete.error){await db.from("planned_meals").delete().in("id",inserted.data.map(x=>x.id));throw oldDelete.error}
    planned=planned.filter(e=>e.plan_date<startDate||e.plan_date>endDate||!targetKeys.includes(e.person||"me")).concat(inserted.data);
    drawPlanner();drawShopping();$("#shuffle-dialog").close();shuffleTargetDate=null;
    toast(singleDay?"Your "+dayLabel+" plan is ready!":generated.length<targetPeople.length*21?"Plan created. Some slots stayed empty because no suitable recipes were available.":"Your new week is ready!");
  }catch(err){toast("Couldn't create the plan: "+(err.message||"Please try again."))}
  finally{button.disabled=false;button.textContent="✦ Generate plan"}
}
let pickerTypeFilter="All";function pick(d,slot,mealId=null,person="me"){$("#picker-day").value=d||dateKey(week);$("#picker-slot").value=slot||"Dinner";$("#picker-person").value=person;$("#picker-search").value="";pickerTypeFilter="All";drawPicker();$("#picker-dialog").showModal();if(mealId){let target=$("#picker-meals [data-pick=\""+mealId+"\"]");if(target)target.click()}}
function drawPicker(){let q=$("#picker-search").value.toLowerCase().trim(),person=$("#picker-person").value||"me",personInfo=plannerPeople.find(p=>p.person_key===person),items=meals.filter(m=>m.owner_id===user.id&&mealFitsPerson(m,personInfo)&&(pickerTypeFilter==="All"||(m.meal_types||[]).includes(pickerTypeFilter))&&(m.name+" "+summary(m)).toLowerCase().includes(q));$("#picker-meals").innerHTML=items.length?items.map(m=>'<button type="button" class="picker-meal" data-pick="'+m.id+'" aria-label="Add '+esc(m.name)+' to your plan"><span class="picker-meal-image">'+(m.photo_path?'<img '+(mealPhotoUrl(m.id)?'src="'+mealPhotoUrl(m.id)+'"':'data-photo-pending="true" data-meal-photo-id="'+m.id+'"')+' loading="lazy" decoding="async" alt="'+esc(m.name)+'">':'<span class="picker-placeholder">✳</span>')+'</span><span class="picker-meal-body"><strong>'+esc(m.name)+'</strong>'+((m.meal_types||[]).length?'<small>'+esc(m.meal_types[0])+'</small>':'')+'</span></button>').join(""):'<div class="shopping-empty">No saved meals yet.</div>';watchMealPhotos($("#picker-meals"))}
async function addEntry(mid,day,slot,portions=1,person="me"){let r=await db.from("planned_meals").insert({owner_id:user.id,meal_id:mid,plan_date:day,slot,portions,person}).select().single();if(r.error){toast(r.error.message);return}planned.push(r.data);drawPlanner();drawShopping();toast("Added to your weekly plan")}
let activePlannerDrag=null,plannerLongPressTimer=null,pendingPlannerTouch=null,suppressPlannerClick=false;
async function movePlannedEntry(entryId,slotEl){const entry=planned.find(x=>x.id===entryId);if(!entry||!slotEl)return;const next={plan_date:slotEl.dataset.day,slot:slotEl.dataset.slot,person:slotEl.dataset.person||"me"};if(entry.plan_date===next.plan_date&&entry.slot===next.slot&&(entry.person||"me")===next.person)return;const result=await db.from("planned_meals").update(next).eq("id",entryId);if(result.error){toast("Couldn't move meal: "+result.error.message);return}Object.assign(entry,next);drawPlanner();drawShopping();toast("Meal moved in your planner")}
async function plannerClick(e){if(suppressPlannerClick){suppressPlannerClick=false;e.preventDefault();return}let a=e.target.closest("[data-act]");if(a){e.preventDefault();e.stopPropagation();let entry=planned.find(x=>x.id===a.dataset.entry);if(!entry)return;if(a.dataset.act==="duplicate"){let r=await db.from("planned_meals").insert({owner_id:user.id,meal_id:entry.meal_id,plan_date:entry.plan_date,slot:entry.slot,portions:entry.portions,person:entry.person||"me"}).select().single();if(r.error){toast("Could not duplicate meal: "+r.error.message);return}planned.push(r.data);drawPlanner();drawShopping();toast("Meal duplicated in the same day and meal slot")}else if(a.dataset.act==="remove"){let r=await db.from("planned_meals").delete().eq("id",entry.id);if(r.error){toast(r.error.message);return}planned=planned.filter(x=>x.id!==entry.id);drawPlanner();drawShopping();toast("Meal removed from your plan")}else{let n=prompt("How many portions?",entry.portions);if(n!==null&&Number(n)>0){let r=await db.from("planned_meals").update({portions:Number(n)}).eq("id",entry.id);if(r.error){toast(r.error.message);return}entry.portions=Number(n);drawPlanner();drawShopping()}}return}let dayPlan=e.target.closest("[data-plan-day]");if(dayPlan){openShuffleDialog(dayPlan.dataset.planDay);return}let b=e.target.closest("[data-day][data-slot]");if(b){if(!meals.length){toast("Add meals to your library first.");view("meals")}else pick(b.dataset.day,b.dataset.slot,null,b.dataset.person||"me");return}}
async function clearWeek(){
 const startDate=dateKey(week),endDate=dateKey(dayDate(6)),entries=weekItems();
 if(!entries.length){toast("This week is already empty.");return}
 if(!confirm("Are you sure you want to delete everything?"))return;
 try{
  const result=await db.from("planned_meals").delete().eq("owner_id",user.id).gte("plan_date",startDate).lte("plan_date",endDate);
  if(result.error)throw result.error;
  planned=planned.filter(e=>e.plan_date<startDate||e.plan_date>endDate);
  drawPlanner();drawShopping();toast("This week's plan has been cleared.");
 }catch(err){toast("Couldn't clear this week: "+(err.message||"Please try again."))}
}
function weekItems(){let start=dateKey(week),end=dateKey(dayDate(6));return planned.filter(e=>e.plan_date>=start&&e.plan_date<=end)}
function normalizeShoppingIngredient(value){
 let name=String(value||"").trim().replace(/\s+/g," ");
 if(!name)return "";
 const prep=new Set(["boiled","boil","roasted","roast","baked","bake","cooked","cook","mashed","steamed","steam","fried","fry","grilled","grill","chopped","chop","diced","dice","sliced","slice","grated","grate","peeled","peel","minced","mince","crushed","crush","shredded","shred","cubed","cube","finely","roughly","thinly","freshly","softened","sauteed","sautéed"]);
 name=name.replace(/[,;()]/g," ").replace(/\s+/g," ").trim();
 let words=name.split(" ");
 while(words.length&&prep.has(words[0].toLowerCase()))words.shift();
 while(words.length&&prep.has(words[words.length-1].toLowerCase()))words.pop();
 if(!words.length)return "";
 let last=words[words.length-1].toLowerCase();
 const irregular={leaves:"leaf",loaves:"loaf",knives:"knife",potatoes:"potato",tomatoes:"tomato"};
 if(irregular[last])words[words.length-1]=irregular[last];
 else if(last.length>4&&last.endsWith("ies"))words[words.length-1]=last.slice(0,-3)+"y";
 else if(last.length>4&&/(ches|shes|xes|zes|oes)$/.test(last))words[words.length-1]=last.slice(0,-2);
 else if(last.length>3&&last.endsWith("s")&&!/(ss|us|is)$/.test(last)&&!["asparagus","couscous","hummus","molasses"].includes(last))words[words.length-1]=last.slice(0,-1);
 return words.join(" ").toLocaleLowerCase();
}
function shoppingUnit(unit){
 const raw=String(unit||"g").trim(),u=raw.toLowerCase().replace(/\s+/g,"");
 const map={
  g:{family:"mass",factor:1},gram:{family:"mass",factor:1},grams:{family:"mass",factor:1},
  kg:{family:"mass",factor:1000},kilogram:{family:"mass",factor:1000},kilograms:{family:"mass",factor:1000},
  ml:{family:"volume",factor:1},milliliter:{family:"volume",factor:1},milliliters:{family:"volume",factor:1},millilitre:{family:"volume",factor:1},millilitres:{family:"volume",factor:1},
  l:{family:"volume",factor:1000},liter:{family:"volume",factor:1000},liters:{family:"volume",factor:1000},litre:{family:"volume",factor:1000},litres:{family:"volume",factor:1000},
  piece:{family:"count",factor:1},pieces:{family:"count",factor:1},pc:{family:"count",factor:1},pcs:{family:"count",factor:1}
 };
 return map[u]||{family:"unit:"+u,factor:1};
}
function amounts(){
 let sum=new Map();
 const categoryFor=i=>{
  const linked=i.ingredientId?ingredientLibrary.find(x=>x.id===i.ingredientId):null;
  if(linked?.category)return linked.category;
  const normalized=normalizeShoppingIngredient(i.name);
  const match=ingredientLibrary.find(x=>normalizeShoppingIngredient(x.name)===normalized&&x.category);
  return match?.category||"Uncategorised";
 };
 weekItems().forEach(e=>{
  let m=meals.find(x=>x.id===e.meal_id);if(!m)return;
  (m.ingredients||[]).forEach(i=>{
   if(i.amount===null||i.amount===""||!Number.isFinite(Number(i.amount))||!i.name)return;
   const unit=i.unit||"g",unitInfo=shoppingUnit(unit),name=normalizeShoppingIngredient(i.name);
   if(!name)return;
   const key=name+"|"+unitInfo.family,category=categoryFor(i);
   let item=sum.get(key);
   if(!item){let displayName=String(i.name).trim().replace(/\\s+/g," ").replace(/^[,; ]+|[,; ]+$/g,"");const words=displayName.split(" ");const prep=["boiled","roasted","baked","cooked","mashed","steamed","fried","grilled","chopped","diced","sliced","grated","peeled","minced","crushed","shredded","cubed","finely","roughly","thinly","softened","sauteed","sautéed"];while(words.length&&prep.includes(words[0].toLowerCase()))words.shift();while(words.length&&prep.includes(words[words.length-1].toLowerCase()))words.pop();displayName=words.join(" ")||name;displayName=displayName.charAt(0).toLocaleUpperCase()+displayName.slice(1);item={name:displayName,category,unit,unitFactor:unitInfo.factor,amount:0,legacyKeys:new Set()};sum.set(key,item);}
   if(item.category==="Uncategorised"&&category!=="Uncategorised")item.category=category;
   item.amount+=Number(i.amount)*Number(e.portions||1)*unitInfo.factor;
   item.legacyKeys.add(String(i.name).trim().toLowerCase()+"|"+unit);
  });
 });
 return [...sum.entries()].map(([key,item])=>({...item,key,amount:item.amount/item.unitFactor})).sort((a,b)=>a.name.localeCompare(b.name));
}
let shoppingCheckState={},shoppingCheckWeek="";
function shoppingChecksKey(){return "cires-shopping-checks:"+user.id+":"+dateKey(week)}
function readShoppingChecks(){return shoppingCheckWeek===dateKey(week)?shoppingCheckState:{}}
async function loadShoppingChecks(){
 const wk=dateKey(week);
 const result=await db.from("shopping_checks").select("item_key,is_checked").eq("user_id",user.id).eq("week_start",wk);
 if(result.error)throw result.error;
 const state={};(result.data||[]).forEach(row=>{state[row.item_key]=row.is_checked});
 // Import any checks saved by the previous device-local version, without overwriting cloud values.
 try{
  const legacy=JSON.parse(localStorage.getItem(shoppingChecksKey())||"{}");
  const missing=Object.entries(legacy).filter(([key])=>state[key]===undefined);
  if(missing.length){
   const rows=missing.map(([item_key,is_checked])=>({user_id:user.id,week_start:wk,item_key,is_checked:Boolean(is_checked)}));
   const saved=await db.from("shopping_checks").upsert(rows,{onConflict:"user_id,week_start,item_key"});
   if(saved.error)throw saved.error;
   missing.forEach(([key,value])=>state[key]=Boolean(value));
  }
  localStorage.removeItem(shoppingChecksKey());
 }catch(err){if(err?.message)console.warn("Legacy shopping checks could not be migrated:",err.message);}
 shoppingCheckState=state;shoppingCheckWeek=wk;return state;
}
async function saveShoppingCheck(key,value){
 const wk=dateKey(week),checked=Boolean(value);
 const result=await db.from("shopping_checks").upsert({user_id:user.id,week_start:wk,item_key:key,is_checked:checked,updated_at:new Date().toISOString()},{onConflict:"user_id,week_start,item_key"});
 if(result.error){toast("Couldn't sync this shopping check: "+result.error.message);return false}
 if(shoppingCheckWeek!==wk){shoppingCheckState={};shoppingCheckWeek=wk}
 shoppingCheckState[key]=checked;return true;
}
function shoppingItemKey(i){return i.key||normalizeShoppingIngredient(i.name)+"|"+shoppingUnit(i.unit||"g").family}

let foodUsagePrices={},foodUsageAllPrices={},foodUsageMonth="",foodUsageSelectedWeek=null,foodUsageOpenWeek=null;
function isoWeekStart(year,weekNo){const jan4=new Date(year,0,4,12),monday=new Date(jan4);monday.setDate(jan4.getDate()-((jan4.getDay()+6)%7)+(weekNo-1)*7);return monday}
function isoWeekNumber(date){const d=new Date(date);d.setHours(12,0,0,0);d.setDate(d.getDate()+3-((d.getDay()+6)%7));const year=d.getFullYear(),week1=isoWeekStart(year,1);return {year,week:Math.round((d-week1)/604800000)+1}}
function isoWeeksInYear(year){return isoWeekNumber(new Date(year,11,31,12)).week}
function foodUsageMonthStart(value){return value+"-01"}
function foodUsageItems(forWeek=foodUsageSelectedWeek||startWeek(new Date())){
 const start=dateKey(forWeek),endDate=new Date(forWeek);endDate.setDate(endDate.getDate()+7);const end=dateKey(endDate),sum=new Map();
 planned.filter(e=>e.plan_date>=start&&e.plan_date<end).forEach(entry=>{const meal=meals.find(m=>m.id===entry.meal_id);if(!meal)return;(meal.ingredients||[]).forEach(i=>{if(!i.name||i.amount===""||i.amount===null||!Number.isFinite(Number(i.amount)))return;const unit=i.unit||"g",info=shoppingUnit(unit),normal=normalizeShoppingIngredient(i.name);if(!normal)return;const linked=i.ingredientId?ingredientLibrary.find(x=>x.id===i.ingredientId):ingredientLibrary.find(x=>normalizeShoppingIngredient(x.name)===normal);const key=(linked?.id||normal)+"|"+info.family;let item=sum.get(key);if(!item){item={key,name:linked?.name||String(i.name).trim(),category:linked?.category||"Uncategorised",family:info.family,unitFactor:info.factor,amount:0,baseUnit:info.family==="mass"?"kg":info.family==="volume"?"l":info.family==="count"?"piece":unit};sum.set(key,item)}item.amount+=Number(i.amount)*Number(entry.portions||1)*info.factor})});
 return [...sum.values()].map(x=>({...x,amount:x.amount/x.unitFactor})).sort((a,b)=>a.name.localeCompare(b.name));
}
function foodUsagePriceKey(item){return item.key}
function foodUsageBaseAmount(item){return item.family==="mass"||item.family==="volume"?item.amount/1000:item.amount}
function foodUsageMoney(value){return new Intl.NumberFormat("de-DE",{style:"currency",currency:"EUR"}).format(value)}
async function loadFoodUsagePrices(forWeek){foodUsageMonth=forWeek.getFullYear()+"-"+String(forWeek.getMonth()+1).padStart(2,"0");const {data,error}=await db.from("food_usage_prices").select("ingredient_key,price_per_base,base_unit").eq("month_start",foodUsageMonthStart(foodUsageMonth));if(error){toast("Couldn't load saved food prices: "+error.message);return false}foodUsagePrices=Object.fromEntries((data||[]).map(x=>[x.ingredient_key,{price:Number(x.price_per_base),unit:x.base_unit}]));return true}
function foodUsageWeekTotal(forWeek){const key=dateKey(forWeek),end=new Date(forWeek);end.setDate(end.getDate()+7);const monthKeys=new Set();for(let d=new Date(forWeek);d<end;d.setDate(d.getDate()+1))monthKeys.add(d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-01");const items=foodUsageItems(forWeek);let total=0,priced=0;items.forEach(i=>{let price=null;for(const month of monthKeys){const value=foodUsageAllPrices[month+"|"+i.key];if(Number.isFinite(value)){price=value;break}}if(price!==null){total+=foodUsageBaseAmount(i)*price;priced++}});return items.length&&priced?total:null}
function foodUsageWeekLabel(date){const end=new Date(date);end.setDate(end.getDate()+6);return date.toLocaleDateString("en-GB",{day:"numeric",month:"short"})+" – "+end.toLocaleDateString("en-GB",{day:"numeric",month:"short"})}
async function drawFoodUsage(){const root=$("#food-usage-weeks");if(!root)return;const now=isoWeekNumber(new Date()),year=now.year,selected=foodUsageSelectedWeek||isoWeekStart(now.year,now.week);if(!foodUsageOpenWeek)foodUsageOpenWeek=dateKey(selected);const count=isoWeeksInYear(year);const monthStart=String(new Date().getMonth()+1).padStart(2,"0");const {data:priceRows,error:priceError}=await db.from("food_usage_prices").select("month_start,ingredient_key,price_per_base,base_unit").eq("user_id",user.id).gte("month_start",year+"-"+monthStart+"-01").lte("month_start",year+"-12-01");if(priceError){toast("Couldn\'t load weekly totals: "+priceError.message);foodUsageAllPrices={}}else foodUsageAllPrices=Object.fromEntries((priceRows||[]).map(p=>[p.month_start+"|"+p.ingredient_key,Number(p.price_per_base)]));$("#food-usage-year-label").textContent=year+" · Weekly overview";root.innerHTML=Array.from({length:count-now.week+1},(_,i)=>{const n=now.week+i,d=isoWeekStart(year,n),key=dateKey(d),active=key===foodUsageOpenWeek,amount=foodUsageWeekTotal(d),amountLabel=amount===null?"Add prices":foodUsageMoney(amount);return '<section class="food-usage-week'+(active?' is-open':'')+'"><button type="button" class="food-usage-week-button'+(n===now.week?' current':'')+'" data-food-week="'+key+'" aria-expanded="'+active+'"><span class="food-usage-week-number">Week '+n+'</span><span class="food-usage-week-date">'+foodUsageWeekLabel(d)+'</span><span class="food-usage-week-total">'+amountLabel+'</span><span class="food-usage-week-arrow">'+(active?'−':'+')+'</span></button><div class="food-usage-week-panel" '+(active?'':'hidden')+' data-week-panel="'+key+'">'+(active?'<div class="shopping-empty">Loading this week…</div>':'')+'</div></section>'}).join("");await renderFoodUsageWeek(new Date(foodUsageOpenWeek+"T12:00:00"))}
async function renderFoodUsageWeek(forWeek){foodUsageSelectedWeek=new Date(forWeek);const key=dateKey(forWeek),panel=$('[data-week-panel="'+key+'"]');if(!panel)return;if(!await loadFoodUsagePrices(forWeek))return;const items=foodUsageItems(forWeek),end=new Date(forWeek);end.setDate(end.getDate()+7);const entries=planned.filter(e=>e.plan_date>=key&&e.plan_date<dateKey(end));let total=0,priced=0;items.forEach(i=>{const p=foodUsagePrices[i.key];if(p&&Number.isFinite(p.price)){total+=foodUsageBaseAmount(i)*p.price;priced++}});
 const categories=["Fruit & Vegetables","Meat & Poultry","Fish & Seafood","Dairy & Eggs","Bakery & Bread","Pasta, Rice & Grains","Canned & Jarred","Oils, Sauces & Condiments","Spices & Seasonings","Nuts, Seeds & Spreads","Other","Uncategorised"],groups=new Map();categories.forEach(c=>groups.set(c,[]));items.forEach(i=>groups.get(groups.has(i.category)?i.category:"Uncategorised").push(i));
 const icons={"Fruit & Vegetables":["🥑","fruit"],"Meat & Poultry":["🍗","meat"],"Fish & Seafood":["🐟","fish"],"Dairy & Eggs":["🥚","dairy"],"Bakery & Bread":["🥖","bakery"],"Pasta, Rice & Grains":["🍝","grains"],"Canned & Jarred":["🥫","canned"],"Oils, Sauces & Condiments":["🫒","oils"],"Spices & Seasonings":["🌶️","spices"],"Nuts, Seeds & Spreads":["🥜","nuts"],"Other":["🛒","other"],"Uncategorised":["📦","uncategorised"]};
 const groupHtml=categories.map(cat=>{const list=groups.get(cat),[emoji,theme]=icons[cat];if(!list.length)return "";const rows=list.map(i=>{const saved=foodUsagePrices[i.key],cost=saved?foodUsageBaseAmount(i)*saved.price:null,unit=i.family==="mass"?"€/kg":i.family==="volume"?"€/l":i.family==="count"?"€/piece":"€/"+esc(i.baseUnit),amount=(Math.round(i.amount*100)/100).toLocaleString("de-DE")+" "+(i.family==="mass"?"g":i.family==="volume"?"ml":i.baseUnit);return '<div class="food-usage-row"><div class="food-usage-product"><strong>'+esc(i.name)+'</strong><small>'+amount+' total</small></div><div class="food-usage-controls"><label class="food-usage-price"><span>'+unit+'</span><input type="number" min="0" step="0.01" inputmode="decimal" placeholder="Price" value="'+(saved?esc(saved.price):"")+'" data-food-price="'+esc(i.key)+'" aria-label="Price per '+esc(i.baseUnit)+' for '+esc(i.name)+'"></label><strong class="food-usage-cost">'+(cost===null?"—":foodUsageMoney(cost))+'</strong></div></div>'}).join("");return '<section class="shopping-category category-'+theme+'"><h3 class="shopping-category-title"><span class="shopping-category-heading"><span class="shopping-category-emoji">'+emoji+'</span><span>'+esc(cat)+'</span></span><small>'+list.length+' '+(list.length===1?"product":"products")+'</small></h3><div class="food-usage-category-items">'+rows+'</div></section>'}).join("");
 panel.innerHTML='<div class="food-usage-summary"><div class="summary-card"><strong>'+items.length+'</strong><small>Ingredients</small></div><div class="summary-card"><strong>'+foodUsageMoney(total)+'</strong><small>Estimated total · '+priced+' priced</small></div><div class="summary-card"><strong>'+entries.length+'</strong><small>Planned meals</small></div></div><div class="food-usage-note">Prices are saved for the calendar month containing this week. Enter a price per kg, litre or piece; the estimated total updates automatically.</div><div class="food-usage-groups">'+(groupHtml||'<div class="shopping-empty">No ingredients with quantities were found in the planner for this week.</div>')+'</div>'}
async function saveFoodUsagePrice(input){const item=foodUsageItems(foodUsageSelectedWeek).find(x=>x.key===input.dataset.foodPrice);if(!item)return;const raw=input.value.trim();if(raw===""){const d=await db.from("food_usage_prices").delete().eq("month_start",foodUsageMonthStart(foodUsageMonth)).eq("ingredient_key",item.key);if(d.error)toast("Couldn't remove price: "+d.error.message);else{delete foodUsagePrices[item.key];await renderFoodUsageWeek(foodUsageSelectedWeek)}return}const price=Number(raw);if(!Number.isFinite(price)||price<0)return;const payload={user_id:user.id,month_start:foodUsageMonthStart(foodUsageMonth),ingredient_key:item.key,price_per_base:price,base_unit:item.baseUnit,updated_at:new Date().toISOString()};const r=await db.from("food_usage_prices").upsert(payload,{onConflict:"user_id,month_start,ingredient_key"});if(r.error){toast("Couldn't save price: "+r.error.message);return}foodUsagePrices[item.key]={price,unit:item.baseUnit};await renderFoodUsageWeek(foodUsageSelectedWeek)}

async function drawShopping(){
 updateWeekRangeLabels();
 const shoppingLabel=$("#shopping-week-label");if(shoppingLabel)shoppingLabel.textContent=dateLabel();
 let items=amounts(),n=weekItems().length,state;
 try{state=await loadShoppingChecks()}catch(err){console.error("Shopping checks failed to load:",err);toast("Couldn't load shared shopping checks: "+err.message);state=readShoppingChecks();}
 const isChecked=i=>Boolean(state[shoppingItemKey(i)]);
 $("#shopping-summary").innerHTML='<div class="summary-card"><strong>'+items.length+'</strong><small>Different ingredients</small></div><div class="summary-card"><strong>'+n+'</strong><small>Planned meal entries</small></div>';
 const categoryOrder=["Fruit & Vegetables","Meat & Poultry","Fish & Seafood","Dairy & Eggs","Bakery & Bread","Pasta, Rice & Grains","Canned & Jarred","Oils, Sauces & Condiments","Spices & Seasonings","Nuts, Seeds & Spreads","Other","Uncategorised"];
 const groups=new Map(categoryOrder.map(category=>[category,[]]));
 items.forEach(i=>{const category=groups.has(i.category)?i.category:"Uncategorised";groups.get(category).push(i);});
 const categoryDesign={"Fruit & Vegetables":["🥑","fruit"],"Meat & Poultry":["🍗","meat"],"Fish & Seafood":["🐟","fish"],"Dairy & Eggs":["🥚","dairy"],"Bakery & Bread":["🥖","bakery"],"Pasta, Rice & Grains":["🍝","grains"],"Canned & Jarred":["🥫","canned"],"Oils, Sauces & Condiments":["🫒","oils"],"Spices & Seasonings":["🌶️","spices"],"Nuts, Seeds & Spreads":["🥜","nuts"],"Other":["🛒","other"],"Uncategorised":["📦","uncategorised"]};
 const sections=categoryOrder.map(category=>{
  const group=groups.get(category).sort((a,b)=>Number(isChecked(a))-Number(isChecked(b))||a.name.localeCompare(b.name));
  const [emoji,theme]=categoryDesign[category]||["🛍️","other"];
  const rows=group.length?group.map(i=>{let key=shoppingItemKey(i);return '<div class="shopping-row'+(isChecked(i)?' checked':'')+'"><input type="checkbox" data-shopping-key="'+esc(key)+'" '+(isChecked(i)?'checked':'')+'><label>'+esc(i.name)+'</label><span class="amount">'+(Number.isInteger(i.amount)?i.amount:Math.round(i.amount*100)/100)+' '+esc(i.unit)+'</span></div>'}).join(""):'<div class="shopping-category-empty">Nothing to buy here this week</div>';
  return '<section class="shopping-category category-'+theme+'"><h3 class="shopping-category-title"><span class="shopping-category-heading"><span class="shopping-category-emoji" aria-hidden="true">'+emoji+'</span><span>'+esc(category)+'</span></span><small>'+group.length+' '+(group.length===1?'item':'items')+'</small></h3><div class="shopping-category-items">'+rows+'</div></section>';
 }).join("");
 $("#shopping-list").innerHTML=sections;
 $("#shopping-list").onchange=async e=>{let input=e.target.closest('input[type="checkbox"][data-shopping-key]');if(input){input.disabled=true;const ok=await saveShoppingCheck(input.dataset.shoppingKey,input.checked);if(ok)drawShopping();else input.disabled=false;}};
}

async function loadSpiceCards(){
 let result=await db.from("spice_cards").select("id,owner_id,title,description,ingredients,notes,image_url,created_at,updated_at").order("updated_at",{ascending:false});
 if(result.error)throw result.error;
 spiceCards=result.data||[];
 await Promise.all(spiceCards.map(async card=>{card.image_path=card.image_url||null;if(card.image_path&&!/^https?:|^data:/.test(card.image_path)){const signed=await db.storage.from(PHOTO_BUCKET).createSignedUrl(card.image_path,3600);card.image_url=signed.error?"":signed.data.signedUrl;}}));
 if(!spiceCards.length){
  const seed={owner_id:user.id,title:"Pumpkin",description:"Pumpkin has a mild, naturally sweet, earthy flavor and becomes soft and buttery when cooked. Its gentle sweetness works in two directions: warm spices can deepen its sweet, comforting character, while toasted spices and green herbs bring out a more savory, earthy side. These are useful starting points rather than strict rules.",ingredients:[
   {group:"Warm & sweet",name:"Cinnamon stick"},{group:"Warm & sweet",name:"Fresh ginger"},{group:"Warm & sweet",name:"Nutmeg"},{group:"Warm & sweet",name:"Whole cloves"},
   {group:"Savory & earthy",name:"Cumin seeds"},{group:"Savory & earthy",name:"Coriander seeds"},{group:"Savory & earthy",name:"Dried smoked chili"},{group:"Savory & earthy",name:"Fresh sage leaves"},{group:"Savory & earthy",name:"Thyme"},{group:"Savory & earthy",name:"Black pepper"}
  ],notes:"Try the two directions separately first. For a warm version, use cinnamon, ginger and a little nutmeg. For a savory version, toast cumin and coriander seeds briefly, then add smoked paprika, black pepper and sage or thyme.\n\nLater, add your own shop links or links to ready-made spice blends here."};
  const created=await db.from("spice_cards").insert(seed).select("id,owner_id,title,description,ingredients,notes,image_url,created_at,updated_at").single();
  if(created.error)throw created.error;
  spiceCards=[{...created.data,image_path:created.data.image_url||null}];
 }
}
async function loadSpiceProducts(){
 const r=await db.from("spice_products").select("id,owner_id,title,product_url,image_url,notes,created_at,updated_at").order("created_at",{ascending:false});
 if(r.error)throw r.error;
 spiceProducts=r.data||[];
 await Promise.all(spiceProducts.map(async p=>{p.image_path=p.image_url||null;if(p.image_path&&!/^https?:|^data:/.test(p.image_path)){const signed=await db.storage.from(PHOTO_BUCKET).createSignedUrl(p.image_path,3600);p.image_url=signed.error?"":signed.data.signedUrl;}}));
 if(!spiceProducts.some(p=>p.title==="Ostmann – Let’s Do Mischungen")){
  const seed={owner_id:user.id,title:"Ostmann – Let’s Do Mischungen",product_url:"https://fuchsgruppe.shop/ostmann/produkte/mischungen/lets-do-mischungen/",image_url:"https://fuchsgruppe.shop/media/16/f8/c5/1695310229/Lets_Do_Header_LP_web.png",notes:"Ostmann's Let's Do range of spice blends and toppings. Explore the collection and choose your favorites."};
  const added=await db.from("spice_products").insert(seed).select("id,owner_id,title,product_url,image_url,notes,created_at,updated_at").single();
  if(added.error)throw added.error;
  spiceProducts.unshift({...added.data,image_path:added.data.image_url});
 }
}
function drawSpiceProducts(){
 const grid=$("#spice-product-grid");if(!grid)return;
 grid.innerHTML=spiceProducts.map(p=>'<article class="spice-product-card"><div class="spice-product-image">'+(p.image_url?'<img src="'+esc(p.image_url)+'" alt="'+esc(p.title)+'">':'<div class="spice-image-placeholder"><span>✿</span><small>Add a product photo</small></div>')+'</div><div class="spice-product-body"><h2>'+esc(p.title)+'</h2>'+(p.notes?'<p>'+esc(p.notes)+'</p>':'')+'<div class="spice-product-actions"><a class="button primary" href="'+esc(p.product_url)+'" target="_blank" rel="noopener noreferrer">View product ↗</a><button type="button" class="button light" data-spice-product-edit="'+p.id+'">Edit</button><button type="button" class="button light" data-spice-product-delete="'+p.id+'">Delete</button></div></div></article>').join("");
 $("#spice-product-count").textContent=spiceProducts.length+" "+(spiceProducts.length===1?"spice":"spices");
 $("#spice-product-empty").hidden=spiceProducts.length>0;
}
function openSpiceProductForm(product){
 spiceProductEditingId=product?.id||null;spiceProductImageFile=null;
 $("#spice-product-form").reset();$("#spice-product-form-title").textContent=product?"Edit spice":"Add a spice";
 $("#spice-product-title").value=product?.title||"";
 $("#spice-product-url").value=product?.product_url||"";
 $("#spice-product-notes").value=product?.notes||"";
 $("#spice-product-photo-preview").innerHTML=product?.image_url?'<img src="'+esc(product.image_url)+'" alt="Product photo preview">':"";
 $("#spice-product-form-dialog").showModal();
}
async function saveSpiceProduct(e){
 e.preventDefault();const button=$("#save-spice-product");button.disabled=true;button.textContent="Saving…";
 try{
  const existing=spiceProducts.find(x=>x.id===spiceProductEditingId);let imagePath=existing?.image_path||(existing?.image_url?.startsWith("http")?existing.image_url:null);
  if(spiceProductImageFile){const blob=await compressSpiceImage(spiceProductImageFile);imagePath=user.id+"/spice-product-"+(spiceProductEditingId||Date.now())+"-"+Date.now()+".jpg";const up=await db.storage.from(PHOTO_BUCKET).upload(imagePath,blob,{upsert:true,contentType:"image/jpeg",cacheControl:"3600"});if(up.error)throw up.error;}
  const payload={owner_id:user.id,title:$("#spice-product-title").value.trim(),product_url:$("#spice-product-url").value.trim(),image_url:imagePath,notes:$("#spice-product-notes").value.trim(),updated_at:new Date().toISOString()};
  let saved;
  if(spiceProductEditingId){const r=await db.from("spice_products").update(payload).eq("id",spiceProductEditingId).select("id,owner_id,title,product_url,image_url,notes,created_at,updated_at").single();if(r.error)throw r.error;saved=r.data;spiceProducts=spiceProducts.map(x=>x.id===saved.id?{...saved,image_path:imagePath}:x);}
  else{const r=await db.from("spice_products").insert(payload).select("id,owner_id,title,product_url,image_url,notes,created_at,updated_at").single();if(r.error)throw r.error;saved=r.data;spiceProducts.unshift({...saved,image_path:imagePath});}
  if(imagePath&&!/^https?:|^data:/.test(imagePath)){const signed=await db.storage.from(PHOTO_BUCKET).createSignedUrl(imagePath,3600);if(!signed.error){const target=spiceProducts.find(x=>x.id===saved.id);if(target)target.image_url=signed.data.signedUrl;}}
  $("#spice-product-form-dialog").close();drawSpiceProducts();toast("Spice saved.");
 }catch(err){toast("Couldn't save the spice: "+(err.message||"Please try again."));}
 finally{button.disabled=false;button.textContent="Save spice";}
}
async function deleteSpiceProduct(id){
 const p=spiceProducts.find(x=>x.id===id);if(!p||!confirm("Delete "+p.title+" from your spice collection?"))return;
 const r=await db.from("spice_products").delete().eq("id",id);if(r.error){toast("Couldn't delete the spice: "+r.error.message);return;}
 spiceProducts=spiceProducts.filter(x=>x.id!==id);drawSpiceProducts();toast("Spice deleted.");
}
async function loadMySpiceBlends(){
 const r=await db.from("homemade_spice_blends").select("id,owner_id,title,ingredients,instructions,uses,storage_notes,image_url,created_at,updated_at").order("created_at",{ascending:false});
 if(r.error)throw r.error;mySpiceBlends=r.data||[];
 await Promise.all(mySpiceBlends.map(async b=>{b.image_path=b.image_url||null;if(b.image_path&&!/^https?:|^data:/.test(b.image_path)){const x=await db.storage.from(PHOTO_BUCKET).createSignedUrl(b.image_path,3600);b.image_url=x.error?"":x.data.signedUrl;}}));
 if(!mySpiceBlends.length){
  const seed={owner_id:user.id,title:"Savory Pumpkin Spice Blend",ingredients:[{name:"Smoked paprika",amount:"2 tbsp"},{name:"Ground cumin",amount:"1 tbsp"},{name:"Ground coriander",amount:"1 tbsp"},{name:"Garlic powder",amount:"2 tsp"},{name:"Dried thyme",amount:"2 tsp"},{name:"Dried rosemary, crushed",amount:"1 tsp"},{name:"Black pepper",amount:"1 tsp"},{name:"Ground cinnamon",amount:"½ tsp"}],instructions:"Mix all ingredients thoroughly and store in a clean, completely dry, airtight glass jar.",uses:"Use about 1 teaspoon per 200 g pumpkin with a little olive oil. Also works with potatoes, carrots, chickpeas and chicken.",storage_notes:"Keep tightly closed in a cool, dark, dry cupboard away from heat and steam. Use a dry spoon. Best flavor within 3–6 months. Discard if damp, moldy or musty."};
  const made=await db.from("homemade_spice_blends").insert(seed).select("id,owner_id,title,ingredients,instructions,uses,storage_notes,image_url,created_at,updated_at").single();
  if(made.error)throw made.error;mySpiceBlends=[{...made.data,image_path:null}];
 }
}
function drawMySpiceBlends(){
 const grid=$("#my-spice-grid");if(!grid)return;
 grid.innerHTML=mySpiceBlends.map(b=>'<article class="homemade-spice-card'+(b.flipped?' is-flipped':'')+'" data-my-spice-card="'+b.id+'" tabindex="0" role="button" aria-label="'+esc(b.title)+'. Flip to see ingredients."><div class="homemade-spice-flipper"><section class="homemade-spice-face homemade-spice-front"><div class="spice-product-image">'+(b.image_url?'<img src="'+esc(b.image_url)+'" alt="'+esc(b.title)+'">':'<div class="spice-image-placeholder"><span>✿</span><small>Add a photo of your blend</small></div>')+'</div><div class="homemade-spice-front-title"><h2>'+esc(b.title)+'</h2><span>↻ Tap to see ingredients</span></div></section><section class="homemade-spice-face homemade-spice-back" aria-label="Ingredients for '+esc(b.title)+'"><div class="homemade-spice-back-inner"><div class="eyebrow">HOMEMADE BLEND</div><h2>'+esc(b.title)+'</h2><h3>Ingredients</h3><ul class="homemade-spice-ingredients">'+(b.ingredients||[]).map(x=>'<li><span>'+esc(x.name)+'</span><strong>'+esc(x.amount||"")+'</strong></li>').join("")+'</ul>'+(b.uses?'<p><strong>How to use:</strong> '+esc(b.uses)+'</p>':'')+(b.storage_notes?'<p><strong>Storage:</strong> '+esc(b.storage_notes)+'</p>':'')+'<div class="spice-product-actions"><button type="button" class="button light" data-my-spice-edit="'+b.id+'">Edit</button><button type="button" class="button light" data-my-spice-delete="'+b.id+'">Delete</button></div><small class="homemade-spice-flip-hint">Tap card to turn back</small></div></section></div></article>').join("");
 $("#my-spice-count").textContent=mySpiceBlends.length+" "+(mySpiceBlends.length===1?"blend":"blends");$("#my-spice-empty").hidden=mySpiceBlends.length>0;
}
function openMySpiceForm(blend){
 mySpiceEditingId=blend?.id||null;mySpiceImageFile=null;$("#my-spice-form").reset();$("#my-spice-form-title").textContent=blend?"Edit your blend":"Add your own spice blend";
 $("#my-spice-title").value=blend?.title||"";$("#my-spice-ingredients").value=(blend?.ingredients||[]).map(x=>x.amount?x.name+" — "+x.amount:x.name).join("\n");
 $("#my-spice-instructions").value=blend?.instructions||"";$("#my-spice-uses").value=blend?.uses||"";$("#my-spice-storage").value=blend?.storage_notes||"";
 $("#my-spice-photo-preview").innerHTML=blend?.image_url?'<img src="'+esc(blend.image_url)+'" alt="Blend photo preview">':"";$("#my-spice-form-dialog").showModal();
}
function parseMySpiceIngredients(value){return value.split("\n").map(line=>line.trim()).filter(Boolean).map(line=>{const parts=line.split(/\s+[—-]\s+/);return {name:parts[0],amount:parts.slice(1).join(" — ")}});}
async function saveMySpiceBlend(e){
 e.preventDefault();const button=$("#save-my-spice");button.disabled=true;button.textContent="Saving…";
 try{
  const existing=mySpiceBlends.find(x=>x.id===mySpiceEditingId);let imagePath=existing?.image_path||(existing?.image_url?.startsWith("http")?existing.image_url:null);
  if(mySpiceImageFile){const blob=await compressSpiceImage(mySpiceImageFile);imagePath=user.id+"/my-spice-"+(mySpiceEditingId||Date.now())+"-"+Date.now()+".jpg";const up=await db.storage.from(PHOTO_BUCKET).upload(imagePath,blob,{upsert:true,contentType:"image/jpeg",cacheControl:"3600"});if(up.error)throw up.error;}
  const payload={owner_id:user.id,title:$("#my-spice-title").value.trim(),ingredients:parseMySpiceIngredients($("#my-spice-ingredients").value),instructions:$("#my-spice-instructions").value.trim(),uses:$("#my-spice-uses").value.trim(),storage_notes:$("#my-spice-storage").value.trim(),image_url:imagePath,updated_at:new Date().toISOString()};
  let saved;if(mySpiceEditingId){const r=await db.from("homemade_spice_blends").update(payload).eq("id",mySpiceEditingId).select("id,owner_id,title,ingredients,instructions,uses,storage_notes,image_url,created_at,updated_at").single();if(r.error)throw r.error;saved=r.data;mySpiceBlends=mySpiceBlends.map(x=>x.id===saved.id?{...saved,image_path:imagePath}:x);}
  else{const r=await db.from("homemade_spice_blends").insert(payload).select("id,owner_id,title,ingredients,instructions,uses,storage_notes,image_url,created_at,updated_at").single();if(r.error)throw r.error;saved=r.data;mySpiceBlends.unshift({...saved,image_path:imagePath});}
  if(imagePath&&!/^https?:|^data:/.test(imagePath)){const x=await db.storage.from(PHOTO_BUCKET).createSignedUrl(imagePath,3600);if(!x.error){const target=mySpiceBlends.find(b=>b.id===saved.id);if(target)target.image_url=x.data.signedUrl;}}
  $("#my-spice-form-dialog").close();drawMySpiceBlends();toast("Your spice blend was saved.");
 }catch(err){toast("Couldn't save the blend: "+(err.message||"Please try again."));}
 finally{button.disabled=false;button.textContent="Save blend";}
}
async function deleteMySpiceBlend(id){
 const b=mySpiceBlends.find(x=>x.id===id);if(!b||!confirm("Delete "+b.title+"?"))return;
 const r=await db.from("homemade_spice_blends").delete().eq("id",id);if(r.error){toast("Couldn't delete the blend: "+r.error.message);return;}
 mySpiceBlends=mySpiceBlends.filter(x=>x.id!==id);drawMySpiceBlends();toast("Blend deleted.");
}
function spiceCardMarkup(card){
 const names=(card.ingredients||[]).slice(0,4).map(x=>x.name).join(" · ");
 return '<article class="spice-card" data-spice-card="'+card.id+'" tabindex="0" role="button" aria-label="Open '+esc(card.title)+' flavour card"><div class="spice-card-image">'+(card.image_url?'<img src="'+esc(card.image_url)+'" alt="'+esc(card.title)+' and its whole spice pairings">':'<div class="spice-image-placeholder"><span>✿</span><small>Ingredient photo to come</small></div>')+'</div><div class="spice-card-body"><div class="eyebrow">FLAVOUR PROFILE</div><h2>'+esc(card.title)+'</h2><p>'+esc(card.description)+'</p><div class="spice-card-preview">'+esc(names)+(card.ingredients?.length>4?' · …':'')+'</div><span class="spice-card-open">Explore pairings →</span></div></article>';
}
function drawSpiceCards(){
 const grid=$("#spice-card-grid");if(!grid)return;
 grid.innerHTML=spiceCards.map(spiceCardMarkup).join("");
 $("#spice-card-count").textContent=spiceCards.length+" "+(spiceCards.length===1?"card":"cards");
 $("#spice-empty").hidden=spiceCards.length>0;
}
function openSpiceDetail(id){
 const card=spiceCards.find(x=>x.id===id);if(!card)return;
 const groups={};(card.ingredients||[]).forEach(item=>{const group=item.group||"Ingredients";(groups[group]??=[]).push(item.name)});
 const ingredients=Object.entries(groups).map(([group,names])=>'<section class="spice-detail-group"><h3>'+esc(group)+'</h3><ul>'+names.map(n=>'<li>'+esc(n)+'</li>').join("")+'</ul></section>').join("");
 const notes=esc(card.notes||"No notes yet.").replace(/(https?:\/\/[^\s<]+)/g,'<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>');
 $("#spice-detail-content").innerHTML='<div class="spice-detail-hero">'+(card.image_url?'<img src="'+esc(card.image_url)+'" alt="'+esc(card.title)+'">':'<div class="spice-detail-placeholder">✿<small>Whole ingredients photo will be added later</small></div>')+'</div><div class="spice-detail-inner"><div class="eyebrow">FLAVOUR PROFILE</div><h2>'+esc(card.title)+'</h2><p class="spice-detail-description">'+esc(card.description)+'</p><h3>Ingredients that pair well</h3>'+ingredients+'<section class="spice-notes"><h3>Notes & useful links</h3><p>'+notes+'</p></section><div class="modal-footer spice-detail-actions"><button type="button" class="button light" data-spice-edit="'+card.id+'">Edit card</button><button type="button" class="button light" data-spice-delete="'+card.id+'">Delete</button><button type="button" class="button primary" data-spice-close>Close</button></div></div>';
 $("#spice-detail-dialog").showModal();
}
function parseSpiceIngredients(value){
 return value.split("\n").map(line=>line.trim()).filter(Boolean).map(line=>{const i=line.indexOf(":");return i>0?{group:line.slice(0,i).trim(),name:line.slice(i+1).trim()}:{group:"Ingredients",name:line}}).filter(x=>x.name);
}
function openSpiceForm(card){
 spiceEditingId=card?.id||null;spiceImageFile=null;
 $("#spice-form").reset();$("#spice-form-title").textContent=card?"Edit flavour card":"Add a flavour card";
 $("#spice-title").value=card?.title||"";$("#spice-description").value=card?.description||"";
 $("#spice-photo-preview").innerHTML=card?.image_url?'<img src="'+esc(card.image_url)+'" alt="Photo preview">':"";
 $("#spice-ingredients").value=(card?.ingredients||[]).map(x=>(x.group&&x.group!=="Ingredients"?x.group+": ":"")+x.name).join("\n");
 $("#spice-notes").value=card?.notes||"";
 $("#spice-form-dialog").showModal();
}
async function compressSpiceImage(file){
 if(file.size>20*1024*1024)throw new Error("Choose a photo smaller than 20 MB.");
 const bitmap=await createImageBitmap(file),scale=Math.min(1,1400/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement("canvas");
 canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
 canvas.getContext("2d").drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();
 return await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error("Could not prepare this photo.")),"image/jpeg",.82));
}
async function saveSpiceCard(e){
 e.preventDefault();const button=$("#save-spice-card");button.disabled=true;button.textContent="Saving…";
 try{
  const existing=spiceCards.find(x=>x.id===spiceEditingId);let imagePath=existing?.image_path||(existing?.image_url?.startsWith("data:")?existing.image_url:null);
  if(spiceImageFile){button.textContent="Preparing photo…";const blob=await compressSpiceImage(spiceImageFile);imagePath=user.id+"/spice-"+(spiceEditingId||Date.now())+"-"+Date.now()+".jpg";button.textContent="Uploading photo…";const upload=await db.storage.from(PHOTO_BUCKET).upload(imagePath,blob,{upsert:true,contentType:"image/jpeg",cacheControl:"3600"});if(upload.error)throw upload.error;}
  const payload={owner_id:user.id,title:$("#spice-title").value.trim(),description:$("#spice-description").value.trim(),ingredients:parseSpiceIngredients($("#spice-ingredients").value),notes:$("#spice-notes").value.trim(),image_url:imagePath,updated_at:new Date().toISOString()};
  let saved;
  if(spiceEditingId){const r=await db.from("spice_cards").update(payload).eq("id",spiceEditingId).select("id,owner_id,title,description,ingredients,notes,image_url,created_at,updated_at").single();if(r.error)throw r.error;saved=r.data;spiceCards=spiceCards.map(x=>x.id===spiceEditingId?{...saved,image_path:imagePath}:x);}
  else{const r=await db.from("spice_cards").insert(payload).select("id,owner_id,title,description,ingredients,notes,image_url,created_at,updated_at").single();if(r.error)throw r.error;saved=r.data;spiceCards.unshift({...saved,image_path:imagePath});}
  if(imagePath&&!imagePath.startsWith("data:")){const signed=await db.storage.from(PHOTO_BUCKET).createSignedUrl(imagePath,3600);if(!signed.error){const target=spiceCards.find(x=>x.id===saved.id);if(target)target.image_url=signed.data.signedUrl;}}
  $("#spice-form-dialog").close();$("#spice-detail-dialog").close();drawSpiceCards();toast("Flavour card saved.");
 }catch(err){toast("Couldn't save the card: "+(err.message||"Please try again."));}
 finally{button.disabled=false;button.textContent="Save card";}
}
async function deleteSpiceCard(id){
 const card=spiceCards.find(x=>x.id===id);if(!card||!confirm("Delete the "+card.title+" card? This cannot be undone."))return;
 const r=await db.from("spice_cards").delete().eq("id",id);if(r.error){toast("Couldn't delete the card: "+r.error.message);return;}
 spiceCards=spiceCards.filter(x=>x.id!==id);$("#spice-detail-dialog").close();drawSpiceCards();toast("Card deleted.");
}
function printView(v){queryAll(".view").forEach(x=>x.classList.toggle("print-target",x.id==="view-"+v));requestAnimationFrame(()=>window.print())}
function download(data,name){let a=document.createElement("a"),u=URL.createObjectURL(new Blob([data],{type:"application/json"}));a.href=u;a.download=name;a.click();URL.revokeObjectURL(u)}
async function exportData(){let payload={app:"Cires Family Meal Planner",version:3,meals:meals.map(({id,name,instructions,notes,ingredients,meal_types,calories_kcal,protein_g,carbs_g,fat_g,fiber_g})=>({id,name,instructions,notes,ingredients,meal_types:meal_types||[],calories_kcal,protein_g,carbs_g,fat_g,fiber_g})),planned_meals:planned};download(JSON.stringify(payload,null,2),"cires-family-meal-planner-backup.json")}
async function importData(e){let f=e.target.files[0];if(!f)return;try{let d=JSON.parse(await f.text());if(!Array.isArray(d.meals))throw Error("Invalid backup");if(!confirm("Import these meals into your account? Existing meals will not be deleted."))return;for(let m of d.meals){let ins=await db.from("meals").insert({owner_id:user.id,name:m.name,instructions:m.instructions||"",notes:m.notes||"",meal_types:Array.isArray(m.meal_types)?m.meal_types:[],calories_kcal:m.calories_kcal??null,protein_g:m.protein_g??null,carbs_g:m.carbs_g??null,fat_g:m.fat_g??null,fiber_g:m.fiber_g??null}).select("id").single();if(ins.error)throw ins.error;let mealId=ins.data.id;let rows=await Promise.all((m.ingredients||[]).map(async(i,n)=>({meal_id:mealId,owner_id:user.id,ingredient_id:await resolveIngredientId(i.name,i.ingredientId||""),name:i.name,amount:i.amount===""?null:i.amount,unit:i.unit||"g",calories_per_100g:i.caloriesPer100??null,ingredient_group:i.group||"",sort_order:n})));if(rows.length){let ir=await db.from("meal_ingredients").insert(rows);if(ir.error)throw ir.error}if(m.photo_data){let source=await fetch(m.photo_data);let original=await source.blob();let optimized=await compressMealPhoto(new File([original],"recipe-photo",{type:original.type||"image/png"}));let ext=optimized.type==="image/webp"?"webp":"jpg";let path=user.id+"/"+mealId+"-"+Date.now()+"."+ext;let up=await db.storage.from(PHOTO_BUCKET).upload(path,optimized,{upsert:true,contentType:optimized.type});if(up.error)throw up.error;let pr=await db.from("meals").update({photo_path:path}).eq("id",mealId);if(pr.error)throw pr.error}}await loadAll();drawMeals();drawPlanner();drawShopping();toast("Recipe backup imported")}catch(err){toast("Import failed: "+err.message)}finally{e.target.value=""}}
async function init(){ 
$("#auth-form").onsubmit=authSubmit;
if(!db){showAuth("login","The sign-in service did not load. Please refresh the page. If this continues, tell me.");return}
if(pendingShareToken){await openSharedMeal();const {data:{session}}=await db.auth.getSession();if(session?.user){user=session.user;}return}
$("#today-label").textContent=new Date().toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric"});

const mobileNavHandle=$("#mobile-nav-handle"),mobileSidebar=$(".sidebar");
if(mobileNavHandle&&mobileSidebar){
 let navStartY=null;
 const setMobileNavExpanded=expanded=>{mobileSidebar.classList.toggle("mobile-nav-expanded",expanded);mobileNavHandle.setAttribute("aria-expanded",String(expanded));mobileNavHandle.setAttribute("aria-label",expanded?"Collapse navigation":"Expand navigation")};
 mobileNavHandle.addEventListener("click",()=>setMobileNavExpanded(!mobileSidebar.classList.contains("mobile-nav-expanded")));
 mobileNavHandle.addEventListener("pointerdown",e=>{navStartY=e.clientY;mobileNavHandle.setPointerCapture?.(e.pointerId)});
 mobileNavHandle.addEventListener("pointerup",e=>{if(navStartY===null)return;const delta=navStartY-e.clientY;if(Math.abs(delta)>24)setMobileNavExpanded(delta>0);navStartY=null});
 mobileNavHandle.addEventListener("pointercancel",()=>{navStartY=null});
}

queryAll("[data-view]").forEach(b=>b.onclick=()=>{view(b.dataset.view);closeMobileMenu()});
function closeMobileMenu(){const menu=$("#mobile-menu"),toggle=$("#mobile-menu-toggle");if(menu){menu.hidden=true;toggle?.setAttribute("aria-expanded","false");toggle?.setAttribute("aria-label","Open navigation menu")}}
$("#mobile-menu-toggle").onclick=()=>{const menu=$("#mobile-menu"),toggle=$("#mobile-menu-toggle");menu.hidden=!menu.hidden;toggle.setAttribute("aria-expanded",String(!menu.hidden));toggle.setAttribute("aria-label",menu.hidden?"Open navigation menu":"Close navigation menu");toggle.textContent=menu.hidden?"☰":"×"};
document.addEventListener("click",e=>{if(!e.target.closest("#mobile-menu")&&!e.target.closest("#mobile-menu-toggle"))closeMobileMenu()});$("#add-spice-card").onclick=()=>openSpiceForm();$("#spice-form").onsubmit=saveSpiceCard;$("#add-spice-product").onclick=()=>openSpiceProductForm();$("#add-my-spice").onclick=()=>openMySpiceForm();$("#my-spice-form").onsubmit=saveMySpiceBlend;$("#my-spice-photo").onchange=e=>{const f=e.target.files?.[0];if(!f)return;mySpiceImageFile=f;const reader=new FileReader();reader.onload=()=>$("#my-spice-photo-preview").innerHTML='<img src="'+reader.result+'" alt="Blend photo preview">';reader.readAsDataURL(f)};$("#my-spice-grid").onclick=e=>{const edit=e.target.closest("[data-my-spice-edit]"),del=e.target.closest("[data-my-spice-delete]"),card=e.target.closest("[data-my-spice-card]");if(edit){e.stopPropagation();openMySpiceForm(mySpiceBlends.find(b=>b.id===edit.dataset.mySpiceEdit));return}if(del){e.stopPropagation();deleteMySpiceBlend(del.dataset.mySpiceDelete);return}if(card){const b=mySpiceBlends.find(x=>x.id===card.dataset.mySpiceCard);if(b){b.flipped=!b.flipped;card.classList.toggle("is-flipped",b.flipped);card.setAttribute("aria-pressed",String(b.flipped));}}};$("#my-spice-grid").onkeydown=e=>{if(e.key==="Enter"||e.key===" "){const card=e.target.closest("[data-my-spice-card]");if(card){e.preventDefault();card.click();}}};$("#spice-product-form").onsubmit=saveSpiceProduct;$("#spice-product-photo").onchange=e=>{const f=e.target.files?.[0];if(!f)return;spiceProductImageFile=f;const reader=new FileReader();reader.onload=()=>$("#spice-product-photo-preview").innerHTML='<img src="'+reader.result+'" alt="Product photo preview">';reader.readAsDataURL(f)};$("#spice-product-grid").onclick=e=>{const edit=e.target.closest("[data-spice-product-edit]"),del=e.target.closest("[data-spice-product-delete]");if(edit)openSpiceProductForm(spiceProducts.find(p=>p.id===edit.dataset.spiceProductEdit));if(del)deleteSpiceProduct(del.dataset.spiceProductDelete)};queryAll("[data-spice-tab]").forEach(b=>b.onclick=()=>{const tab=b.dataset.spiceTab;queryAll("[data-spice-tab]").forEach(x=>x.classList.toggle("active",x===b));$("#spice-products-panel").hidden=tab!=="products";$("#my-spices-panel").hidden=tab!=="mine";$("#spice-pairings-panel").hidden=tab!=="pairings";$("#add-spice-card").hidden=tab!=="pairings";$("#add-spice-card").textContent="＋ Add a pairing"});$("#spice-photo").onchange=async e=>{const file=e.target.files?.[0];if(!file)return;spiceImageFile=file;$("#spice-photo-preview").innerHTML="<small>Preparing preview…</small>";try{const blob=await compressSpiceImage(file);const reader=new FileReader();reader.onload=()=>$("#spice-photo-preview").innerHTML='<img src="'+reader.result+'" alt="Photo preview">';reader.readAsDataURL(blob);}catch(err){spiceImageFile=null;$("#spice-photo-preview").textContent=err.message;}};$("#spice-card-grid").onclick=e=>{const c=e.target.closest("[data-spice-card]");if(c)openSpiceDetail(c.dataset.spiceCard)};$("#spice-card-grid").onkeydown=e=>{if(e.key==="Enter"||e.key===" "){const c=e.target.closest("[data-spice-card]");if(c){e.preventDefault();openSpiceDetail(c.dataset.spiceCard)}}};$("#spice-detail-content").onclick=e=>{const edit=e.target.closest("[data-spice-edit]"),del=e.target.closest("[data-spice-delete]");if(edit){const c=spiceCards.find(x=>x.id===edit.dataset.spiceEdit);$("#spice-detail-dialog").close();openSpiceForm(c)}if(del)deleteSpiceCard(del.dataset.spiceDelete);if(e.target.closest("[data-spice-close]"))$("#spice-detail-dialog").close()};window.addEventListener("popstate",()=>{if(user&&!$("#app-shell").hidden)view(currentView(),false)});window.addEventListener("hashchange",()=>{if(user&&!$("#app-shell").hidden)view(currentView(),false)});
$("#add-meal").onclick=$("#empty-add-meal").onclick=()=>openForm();$("#quick-add-meal").onclick=()=>openForm();$("#family-add-meal").onclick=$("#family-empty-add").onclick=()=>{openForm();$("#meal-family").checked=true;};
$("#meal-search").oninput=drawMeals;queryAll("[data-meal-filter]").forEach(b=>b.onclick=()=>{mealTypeFilter=b.dataset.mealFilter;drawMeals();drawFamilyRecipes()});queryAll("[data-meal-audience-filter]").forEach(b=>b.onclick=()=>{mealAudienceFilter=b.dataset.mealAudienceFilter;drawMeals()});$("#meal-form").onsubmit=saveMeal;$("#add-ingredient").onclick=()=>ingredientRow();
function selectMealPhoto(e){let f=e.target.files[0];if(!f)return;if(f.size>20*1024*1024){toast("Choose an original photo under 20 MB.");e.target.value="";return}photoFile=f;let reader=new FileReader();reader.onload=()=>{$("#photo-preview").innerHTML='<img src="'+reader.result+'" alt="Preview">'};reader.readAsDataURL(f)};$("#meal-photo").onchange=selectMealPhoto;$("#meal-camera").onchange=selectMealPhoto;
$("#meal-grid").onclick=$("#family-grid").onclick=$("#shared-grid").onclick=e=>{let c=e.target.closest("[data-meal]");if(c)detail(c.dataset.meal)};
document.addEventListener("click",e=>{if(e.target instanceof HTMLDialogElement&&e.target.open){if(e.target.id==="meal-dialog")requestMealClose();else e.target.close();return}let b=e.target.closest(".close-dialog");if(b){let d=b.closest("dialog");if(d?.id==="meal-dialog")requestMealClose();else d?.close()}});$("#meal-dialog").addEventListener("cancel",e=>{e.preventDefault();requestMealClose()});
$("#food-usage-weeks").onclick=async e=>{const b=e.target.closest("[data-food-week]");if(!b)return;const key=b.dataset.foodWeek,closing=foodUsageOpenWeek===key;foodUsageOpenWeek=closing?null:key;queryAll(".food-usage-week").forEach(card=>{const active=card.querySelector("[data-food-week]")?.dataset.foodWeek===foodUsageOpenWeek;card.classList.toggle("is-open",active);const button=card.querySelector("[data-food-week]");button.setAttribute("aria-expanded",String(active));button.querySelector(".food-usage-week-arrow").textContent=active?"−":"+";const panel=card.querySelector("[data-week-panel]");panel.hidden=!active;if(active)panel.innerHTML='<div class="shopping-empty">Loading this week…</div>'});if(!closing)await renderFoodUsageWeek(new Date(key+"T12:00:00"))};
$("#prev-week").onclick=()=>{week.setDate(week.getDate()-7);drawPlanner();drawShopping()};
$("#next-week").onclick=()=>{week.setDate(week.getDate()+7);drawPlanner();drawShopping()};
$("#this-week").onclick=()=>{week=startWeek(new Date());drawPlanner();drawShopping()};
$("#shopping-prev-week").onclick=()=>{week.setDate(week.getDate()-7);drawPlanner();drawShopping()};
$("#shopping-next-week").onclick=()=>{week.setDate(week.getDate()+7);drawPlanner();drawShopping()};
$("#shopping-this-week").onclick=()=>{week=startWeek(new Date());drawPlanner();drawShopping()};
$("#week-grid").addEventListener("dragstart",e=>{const card=e.target.closest(".planned-meal[data-entry]");if(!card)return;activePlannerDrag={entryId:card.dataset.entry};e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain",card.dataset.entry);card.classList.add("is-dragging")});
 $("#week-grid").addEventListener("dragend",e=>{e.target.closest(".planned-meal")?.classList.remove("is-dragging");queryAll("#week-grid .slot").forEach(x=>x.classList.remove("drop-target"));activePlannerDrag=null});
 $("#week-grid").addEventListener("dragover",e=>{const slot=e.target.closest("#week-grid .slot");if(!slot||!activePlannerDrag)return;e.preventDefault();e.dataTransfer.dropEffect="move";queryAll("#week-grid .slot").forEach(x=>x.classList.toggle("drop-target",x===slot))});
 $("#week-grid").addEventListener("drop",e=>{const slot=e.target.closest("#week-grid .slot");if(!slot)return;e.preventDefault();const id=e.dataTransfer.getData("text/plain")||activePlannerDrag?.entryId;queryAll("#week-grid .slot").forEach(x=>x.classList.remove("drop-target"));activePlannerDrag=null;if(id)movePlannedEntry(id,slot)});
 $("#week-grid").addEventListener("pointerdown",e=>{if(e.pointerType!=="touch")return;const card=e.target.closest(".planned-meal[data-entry]");if(!card)return;clearTimeout(plannerLongPressTimer);const startX=e.clientX,startY=e.clientY;pendingPlannerTouch={startX,startY,card};plannerLongPressTimer=setTimeout(()=>{activePlannerDrag={entryId:card.dataset.entry,touch:true,startX,startY};card.classList.add("is-dragging")},2000)});
 document.addEventListener("pointermove",e=>{if(!activePlannerDrag?.touch){if(pendingPlannerTouch&&Math.hypot(e.clientX-pendingPlannerTouch.startX,e.clientY-pendingPlannerTouch.startY)>12){clearTimeout(plannerLongPressTimer);pendingPlannerTouch=null}return}e.preventDefault();const slot=document.elementFromPoint(e.clientX,e.clientY)?.closest("#week-grid .slot");queryAll("#week-grid .slot").forEach(x=>x.classList.toggle("drop-target",x===slot))},{passive:false});
 document.addEventListener("pointerup",e=>{clearTimeout(plannerLongPressTimer);pendingPlannerTouch=null;if(!activePlannerDrag?.touch)return;const drag=activePlannerDrag;const slot=document.elementFromPoint(e.clientX,e.clientY)?.closest("#week-grid .slot");document.querySelector('.planned-meal.is-dragging')?.classList.remove("is-dragging");queryAll("#week-grid .slot").forEach(x=>x.classList.remove("drop-target"));activePlannerDrag=null;suppressPlannerClick=true;if(slot)movePlannedEntry(drag.entryId,slot)});
 $("#week-grid").onclick=e=>{if(suppressPlannerClick){suppressPlannerClick=false;e.preventDefault();return}let cycle=e.target.closest("[data-cycle-insight]");if(cycle){const parts=cycle.dataset.cycleInsight.split("-").map(Number),date=new Date(parts[0],parts[1]-1,parts[2],12);openCycleInsights(date);return}let control=e.target.closest("[data-person-action]");if(control){updatePlannerPerson(control.dataset.person,control.dataset.personAction);return}let card=e.target.closest(".planned-meal[data-meal]");if(card&&!e.target.closest("button")){detail(card.dataset.meal);return}plannerClick(e)};$("#week-grid").onkeydown=e=>{if(e.key!=="Enter"&&e.key!==" ")return;let card=e.target.closest(".planned-meal[data-meal]");if(card){e.preventDefault();detail(card.dataset.meal)}};$("#add-planner-person").onclick=openAddPlannerPerson;$("#add-person-form").onsubmit=saveNewPlannerPerson;$("#picker-search").oninput=drawPicker;queryAll("[data-picker-type]").forEach(b=>b.onclick=()=>{pickerTypeFilter=b.dataset.pickerType;queryAll("[data-picker-type]").forEach(x=>{let active=x===b;x.classList.toggle("active",active);x.setAttribute("aria-pressed",String(active))});drawPicker()});$("#shuffle-week").onclick=()=>openShuffleDialog();$("#shuffle-generate").onclick=shuffleWeek;
$("#clear-week").onclick=clearWeek;$("#picker-portions").value="1";$("#picker-meals").onclick=e=>{let b=e.target.closest("[data-pick]");if(b){let portions=Math.max(1,Math.min(99,Math.floor(Number($("#picker-portions").value)||1)));addEntry(b.dataset.pick,$("#picker-day").value,$("#picker-slot").value,portions,$("#picker-person").value||"me");$("#picker-dialog").close()}};
$("#print-menu").onclick=()=>printView("planner");$("#print-shopping").onclick=()=>printView("shopping");
$("#open-cycle-calendar")?.addEventListener("click",()=>{ const menu=$("#profile-menu");if(menu)menu.hidden=true;view("cycle"); });$("#food-usage-weeks")?.addEventListener("change",e=>{const input=e.target.closest("[data-food-price]");if(input)saveFoodUsagePrice(input)});$("#cycle-settings-form").onsubmit=saveCycleSettings;$("#cycle-period-form").onsubmit=addCyclePeriod;$("#cycle-prev-month").onclick=()=>{cycleMonth.setMonth(cycleMonth.getMonth()-1);drawCycleCalendar()};$("#cycle-next-month").onclick=()=>{cycleMonth.setMonth(cycleMonth.getMonth()+1);drawCycleCalendar()};$("#cycle-period-history").onclick=e=>{const b=e.target.closest("[data-cycle-delete]");if(b)deleteCyclePeriod(b.dataset.cycleDelete)};$("#cycle-calendar-grid").onclick=e=>{const day=e.target.closest("[data-cycle-date]");if(day)openCycleDay(day.dataset.cycleDate)};$("#cycle-day-no").onclick=()=>$("#cycle-day-dialog").close();$("#cycle-day-yes").onclick=async()=>{if(selectedCycleDate){const saved=await saveCyclePeriodDate(selectedCycleDate);if(saved)$("#cycle-day-dialog").close()}};$("#cycle-calendar-grid").onclick=e=>{const day=e.target.closest("[data-cycle-date]");if(day)addCyclePeriodFromCalendar(day.dataset.cycleDate)};document.addEventListener("click",e=>{const close=e.target.closest("[data-cycle-insight-close]");if(close)$("#cycle-insight-dialog").close()});
$("#cycle-insight-content").onclick=e=>{if(e.target.closest("[data-open-cycle-calendar]")){$("#cycle-insight-dialog").close();view("cycle");}};
function toggleProfileMenu(){const menu=$("#profile-menu");menu.hidden=!menu.hidden;$("#profile-toggle").setAttribute("aria-expanded",String(!menu.hidden))}$("#profile-toggle").onclick=toggleProfileMenu;$("#profile-page-cycle").onclick=()=>view("cycle");$("#profile-page-signout").onclick=()=>$("#sign-out").click();$("#view-profile").onclick=e=>{const b=e.target.closest("[data-profile-view]");if(b)view(b.dataset.profileView)};
document.addEventListener("click",e=>{if(!e.target.closest(".profile-wrap")&&!e.target.closest("#profile-nav-toggle")){$("#profile-menu").hidden=true;$("#profile-toggle").setAttribute("aria-expanded","false");$("#profile-nav-toggle")?.setAttribute("aria-expanded","false")}});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!$("#profile-menu").hidden){$("#profile-menu").hidden=true;$("#profile-toggle").setAttribute("aria-expanded","false");$("#profile-nav-toggle")?.setAttribute("aria-expanded","false")}});
$("#profile-menu").onclick=async e=>{
 const profileView=e.target.closest("[data-profile-view]");
 if(profileView){e.preventDefault();e.stopPropagation();const target=profileView.dataset.profileView;$("#profile-menu").hidden=true;$("#profile-toggle").setAttribute("aria-expanded","false");view(target);return;}
 const button=e.target.closest("[data-avatar]");if(!button)return;
 e.preventDefault();e.stopPropagation();
 const emoji=button.dataset.avatar,previous=user?.user_metadata?.avatar_emoji||"🌿";
 if(emoji===previous){toast("That's already your avatar.");return}
 queryAll("[data-avatar]").forEach(b=>b.disabled=true);
 $("#profile-toggle").textContent=emoji;$("#profile-avatar-preview")&&($("#profile-avatar-preview").textContent=emoji);
 try{
  const result=await db.auth.updateUser({data:{avatar_emoji:emoji}});
  if(result.error)throw result.error;
  user=result.data.user;renderProfile();toast("Profile avatar updated.");
 }catch(err){
  $("#profile-toggle").textContent=previous;$("#profile-avatar-preview")&&($("#profile-avatar-preview").textContent=previous);renderProfile();
  toast("Couldn't save your avatar: "+(err.message||"Please try again."));
 }finally{queryAll("[data-avatar]").forEach(b=>b.disabled=false)}
};
$("#export-data").onclick=exportData;$("#import-data").onchange=importData;$("#ingredient-library-form").onsubmit=addLibraryIngredient;$("#ingredient-library-search").oninput=drawIngredientLibrary;$("#ingredient-library-list").onclick=e=>{const edit=e.target.closest("[data-library-edit]"),del=e.target.closest("[data-library-delete]");if(edit)editLibraryIngredient(edit.dataset.libraryEdit);if(del)deleteLibraryIngredient(del.dataset.libraryDelete)};
$("#adult-nutrition-profiles")?.addEventListener("click",e=>{const b=e.target.closest("[data-adult-profile]");if(b)editAdultNutritionProfile(b.dataset.adultProfile)});$("#nutrition-profile-form").onsubmit=saveNutritionProfile;$("#nutrition-profile-cancel").onclick=()=>$("#nutrition-profile-dialog").close();$("#nutrition-profile-cancel-bottom").onclick=()=>$("#nutrition-profile-dialog").close();drawAdultNutritionSettings();
 $("#planner-week-start").onchange=async e=>{const selected=Number(e.target.value),previous=plannerWeekStartDay;if(![0,1,2,3,4,5,6].includes(selected))return;plannerWeekStartDay=selected;e.target.disabled=true;try{const result=await db.auth.updateUser({data:{planner_week_start_day:selected}});if(result.error)throw result.error;user=result.data.user;week=startWeek(week);drawPlanner();drawShopping();toast("Your week now starts on "+new Date(2026,0,4+selected).toLocaleDateString("en-US",{weekday:"long"})+".");}catch(err){plannerWeekStartDay=previous;e.target.value=String(previous);toast("Couldn’t save your planner preference: "+(err.message||"Please try again."));}finally{e.target.disabled=false}};
 $("#planner-display-mode").onchange=async e=>{const selected=e.target.value,previous=plannerDisplayMode;if(!["flexible","fixed"].includes(selected))return;plannerDisplayMode=selected;e.target.disabled=true;try{const result=await db.auth.updateUser({data:{planner_display_mode:selected}});if(result.error)throw result.error;user=result.data.user;drawPlanner();toast(selected==="flexible"?"Today will appear first; past days move to the bottom.":"Your planner will keep the selected weekday order.");}catch(err){plannerDisplayMode=previous;e.target.value=previous;toast("Couldn’t save your planner preference: "+(err.message||"Please try again."));}finally{e.target.disabled=false}};
$("#sign-out").onclick=async()=>{await db.auth.signOut();user=null;meals=[];planned=[];spiceCards=[];showAuth("login","You have signed out.")};
db.auth.onAuthStateChange((event,session)=>{if(event==="INITIAL_SESSION")return;if(session?.user){user=session.user;if($("#app-shell").hidden){const sessionUserId=session.user.id;window.setTimeout(()=>{if(user?.id===sessionUserId&&$("#app-shell").hidden)enterApp()},0)}}else if(event==="SIGNED_OUT"){user=null;meals=[];planned=[];showAuth("login")}});
let {data:{session},error}=await db.auth.getSession();if(error){showAuth("login",error.message);return}if(session?.user){user=session.user;await enterApp()}else showAuth("login")
}
document.addEventListener("DOMContentLoaded",init);
