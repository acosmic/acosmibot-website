import { SEASONS, readSeason, saveSeason, seasonalCopy, normalizeAvailability, seasonTheme, paintBackdrop, hazardRotation } from './seasonal.mjs';
import { seasonBitCount } from './seasonal-art.mjs';
import { seasonButtonModels, createSeasonButton, SEASON_ART, SEASON_ART_DIR } from './season-buttons.mjs';
import {drawDarkn1de,createDarkCues,POSE_NAMES,holeTextFor} from './darkn1de-fx.mjs';
import { createRun, step, DT, clamp, specialState, thrustActive, isInverted, resonanceReady, comboBonus, comboWindow, pilotRadius } from './sim.mjs';
import { createPhaseBackdrop, drawSpecial, phaseNames, phaseBlock } from './phases-fx.mjs';
import { flightCamera, rocketSize, obstacleSize } from './camera.mjs';
import { drawNoseHeat, drawPhaseReady, visualHeat, rocketTremble } from './heat-fx.mjs';
import { riderArt, pickRider, RIDERS } from './rocket-art.mjs';
import { flightError, needsReconnect, errorText } from './errors.mjs';
import { DiscordSDK, patchUrlMappings } from '@discord/embedded-app-sdk';
import { api, refreshBoard, renderBoard, boardReady, currentBoard, setRankedAvailable, setSession, verifiedBest, dailyReset, setDailyPrizes, dailyPrizeHeadline, fetchWeekly, fetchDaily, onDailyCourse,
  onBoard, boardData, standingRow, selectBoard } from './leaderboard.mjs';
import { dailyOffered, attemptedFromAuth, utcDay } from './daily-lobby.mjs';
import { createReactionUI } from './reaction-ui.mjs';
import { predictPlacement, verifiedPlacement, placementCopy } from './placement.mjs';
import './style.css';
import { LiveClient, snapshotForView } from './live.mjs';
import { compactParticles, cachedLabel } from './render-cache.mjs';
import { drawObjectArt } from './object-art.mjs';
import { tideStrength, debrisOpacity } from './tide-fx.mjs';
import { drawBlackHole } from './black-hole.mjs';
import { beginCanvasWorld, drawCourseLanes, drawCourseCanvas } from './canvas-course.mjs';
import { drawRadius, edgeDeath } from './course-geometry.mjs';
import { SnapshotPlayback } from './playback.mjs';
import { renderViewers } from './viewers.mjs';
import { Presence } from './presence.mjs';
import { DISCORD_INVITE_URL } from '../../seo/publicRoutes';
import { createJuice, addTrauma, punch, shockwave, updateJuice, rollToward, haptic, heatTier, easeOutCubic, won, createVictoryClock, victoryPose } from './juice.mjs';
import { createAudio } from './audio.mjs';
import { TRACKS, TRACK_CHOICES, SHUFFLE, pickTrack, musicScene } from './music-track.mjs';
import { createInterpolator, tickAlpha } from './interp.mjs';
import { createQualityController, configure as configureQuality, sampleFrame, setBudget, steadyPace, restart as restartQuality, level as qualityLevel,
  createRefreshMeter, sampleRefresh, resetRefresh, frameDivisor, frameBudget, frameDue, QUALITY_MODES, FPS_TARGETS } from './quality.mjs';
import { createPerfSampler, recordFrame, resetPerfSampler, perfBody, sendPerfSample } from './perf-sample.mjs';
import { pipeline, updatePipeline } from './pipeline.mjs';
// v13 course presentation (new modules; game.mjs only calls into them).
import { ENGINE_VERSION, LOBBY_SEED, casualSeed, runArgs, runRequest, engineMismatch } from './flight-setup.mjs';
import { FLIGHT_FIELDS, createSingleBlender } from './flight-fields.mjs';
import { controlCopy, phaseCueLine, abilityName, abilityRule, abilityButton, shipName, points } from './course-copy.mjs';
import { eventFeedback, createFlightLog, logEvent, COLORS } from './course-events.mjs';
import { createCourseHud } from './course-hud.mjs';
import { createFlightHud, showToast, toastTone } from './hud-fx.mjs';
import { warmHud } from './hud-warm.mjs';
import { applyHudTheme } from './hud-theme.mjs';
import { courseCardModel, showCourseCard, hideCourseCard } from './course-card.mjs';
import { createCountdown, belowShip } from './launch-countdown.mjs';
import { resultHeading, resultLines, renderResultLines, weeklyStanding, completeDescription, completed } from './flight-results.mjs';
import { renderForecast, createForecastStore, forecastModel } from './daily-card.mjs';
import { createShipPicker, shipArtSrc, ART_DIR } from './ship-picker.mjs';
import { readLevel, saveLevel, clampLevel, readFlag, saveFlag, recordsModel, topRows, standingsWindow, dailyCardState, DAILY_NOTES, bankChip,
  pauseModel, resultTiles, tilesText, modeName } from './menu-state.mjs';
import { createTabs, createDialog } from './menus.mjs';
import chakra600 from '@fontsource/chakra-petch/files/chakra-petch-latin-600-normal.woff2';
import chakra700 from '@fontsource/chakra-petch/files/chakra-petch-latin-700-normal.woff2';

const elements = new Map();
const $ = id => { if(!elements.has(id))elements.set(id,document.getElementById(id));return elements.get(id); };
const mobileControls=matchMedia('(max-width:600px), (pointer:coarse)');
const setText=(id,value)=>{const node=$(id);if(node.textContent!==value)node.textContent=value;};
const setProp=(id,key,value)=>{const node=$(id);if(node[key]!==value)node[key]=value;};
const setAttr=(id,key,value)=>{const node=$(id);if(node.getAttribute(key)!==value)node.setAttribute(key,value);};
const canvas = $('space');
// Build-time rollback keeps Canvas available without a player-facing switch.
const usePixi=import.meta.env.VITE_EVENT_HORIZON_RENDERER!=='canvas';
const ctx = (usePixi?document.createElement('canvas'):canvas).getContext('2d');
let gpu=null,animationFrame=0,disposed=false;
const phaseBackdrop = createPhaseBackdrop();
// Decoded off the main thread now, so uploading them in the lobby is a plain copy.
const darkImages=Object.fromEntries(POSE_NAMES.map(name=>{const image=new Image();image.src=`/activities/event-horizon/assets/darkn1de-${name}.webp`;image.decode?.().catch(()=>{});return [name,image];}));
const darkCues=createDarkCues();
const DARK_SOUNDS={omen:'omen',lead:'darkLead',arrival:'darkArrival',ignite:'darkIgnite',breach:'darkBreach',defeat:'darkDefeat','claw-warn':'clawWarn','claw-fire':'clawFire','spear-warn':'spearWarn','spear-fire':'spearFire'};
const DARK_HAPTICS={arrival:[90,50,140],ignite:[40,30,80],defeat:[60,40,60,40,160]};
const riderImages=new Map();
// Rider art (rocket-art.mjs) loads on first use, one request per file per session: the
// season's ride for the ship being shown. Until it is ready, or if it is missing, the
// rider's ship-0 art and then the Classic rocket stand in (pickRider).
function riderImage(src){let image=riderImages.get(src);if(!image){image=new Image();image.addEventListener('error',()=>{image.failed=true;},{once:true});image.src=`/activities/event-horizon/assets/${src}`;riderImages.set(src,image);}return image;}
function riderStatus(src){const image=riderImage(src);return image.complete&&image.naturalWidth?'ready':image.failed?'failed':'loading';}
const rocket = riderImage(RIDERS.rocket.src);
// The ship on screen: the picker's in the lobby, the flight's (course.ship) otherwise.
function pilotShip(){return (watching?(watchedCourse?run.course?.ship:shipPicker.ship):['intro','preparing'].includes(mode)&&!killcam?shipPicker.ship:run.course?.ship)|0;}
// {image, art}: what the renderers draw and the anchors measured on it. Once a flight is
// under way its art is kept: a file that finishes loading mid-flight waits for the next
// flight (no texture upload, no anchor change in flight).
let pilotPick=null;
function pilotArt(){
  const riderId=seasonTheme(season).rider,ship=pilotShip(),key=`${riderId}:${ship}`,best=riderArt(riderId,ship);
  const flying=!!killcam||!['intro','preparing','ready'].includes(mode);
  if(pilotPick?.key===key&&pilotPick.art&&(flying||pilotPick.art===best||riderStatus(best.src)==='failed'))return pilotPick;
  const art=pickRider(riderId,ship,riderStatus);
  return pilotPick={key,art,image:art?riderImage(art.src):rocket};
}
const pilotRider=()=>pilotArt().art??riderArt(seasonTheme(season).rider);
const seasonalStorage=(()=>{try{return localStorage;}catch{return null;}})();
// Until server configuration arrives, only Classic is available.
let seasonAvailability=normalizeAvailability(null);
let season='classic';
let pilotStats=null, watchedStats=null, casualStats={attempts:0,deaths:0};
let localDeathPending=false;
function statsCopy(stats){return stats?`Attempt ${Number(stats.attempts).toLocaleString()} · Deaths ${Number(stats.deaths).toLocaleString()}`:'Attempt — · Deaths —';}
function renderSeasonOptions(){
  document.querySelector('.season-options').replaceChildren(...seasonButtonModels(seasonAvailability).map(model=>createSeasonButton(model,{onPick:id=>{season=saveSeason(seasonalStorage,id,seasonAvailability);updateSeason();sound.setSeason(season);resize();}})));
}
function applySeasonAvailability(value){
  seasonAvailability=normalizeAvailability(value);
  const before=season;season=readSeason(seasonalStorage,seasonAvailability);
  // The season is baked into the scene: rebuild (about 30 MB of textures) only when it changed.
  renderSeasonOptions();updateSeason();sound.setSeason(season);if(season!==before)resize();
}
renderSeasonOptions();
function updateSeason(){
  for(const button of document.querySelectorAll('[data-season]'))button.setAttribute('aria-pressed',String(button.dataset.season===season));
  $('season-description').textContent=SEASONS.find(s=>s.id===season).description;
  $('season-rule').textContent=seasonTheme(season).rule;$('game').dataset.season=season;
  const art=SEASON_ART[season];$('daily-card').style.setProperty('--daily-art',art?`url("${SEASON_ART_DIR}${art.src}")`:'none');
  applyHudTheme($('game'),null,season);
}
updateSeason();
let mode = 'intro', run = createRun(LOBBY_SEED, 0), width = 0, height = 0, ratio = 1;
let last = performance.now(), accumulator = 0, visualTime = 0, dashQueued = false;
// Reduced effects: the device's saved choice, else the system's reduced-motion setting.
let reduced = readFlag(seasonalStorage,'reduced') ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
let muted = false, best = 0, savedBest = 0, shake = 0, toastUntil = 0;
// Presentation-only feel and sound. Neither ever feeds back into the simulation.
const juice=createJuice(), sound=createAudio();
sound.setSeason(season);
let death=null, revealPending=false, revealAt=0, frameMs=16.7, shownScore=0, watchAlive=true;
let finalTarget=0, finalAnim=0, bannerTimer=0;
// The tier's particle multiplier (pipeline.mjs) scales the cap; the Canvas fallback stays at high.
const particleCap=()=>reduced?240:Math.round(600*(usePixi?pipeline.features.particles:1));
let heatWarning = 0;
let comboUntil = 0, comboText = '', comboTitle = 'CLOSE CALL';
// 'standard' or 'daily'. Only the Daily button starts a Daily flight; Launch flight,
// New run and R always start an ordinary flight.
let flightMode='standard', runMaxCombo=0;
// The UTC day whose one Daily attempt this pilot has used (null while it is open).
let dailyAttemptedDay=null;
// Crash replay re-simulates the verified inputs locally; it never reaches the server.
let killcam=null;
const KILLCAM_TICKS=180, KILLCAM_SPEED=.35;
const COMBO_MILESTONES=[10,25,50,100];
let ticket=null, replay=[], runGeneration=0, pendingSubmission=null;
// v13 course presentation state. The flight log feeds the results screen (live events only).
let devLab=null; // dev-tools.mjs hooks (DEV builds only; stays null in production)
let flightLog=createFlightLog(), controlsKey='', controls=controlCopy(null), cardTimer=0, watchedCourse=false, abilityShip=-1;
const courseHud=createCourseHud({root:$('course-hud'),feed:$('course-feed'),reduced:()=>reduced});
const flightHud=createFlightHud({root:$('game'),reduced:()=>reduced});
// Ships other than the Wayfarer are bought from the bank on their cards (ship-shop.mjs);
// the server also refuses a ranked ticket for a ship the pilot does not own.
let guide,guideLoading=false;
const shipPicker=createShipPicker({root:$('ship-picker'),storage:(()=>{try{return localStorage;}catch{return null;}})(),onChange:ship=>{sound.play('click');syncAbilityCopy(ship);syncFreeCard(ship);},onHangar:syncBankChip,
  shop:{load:()=>api('/ships'),buy:({ship,price})=>api('/ships/purchase',{ship,price,version:ENGINE_VERSION})}});
let particles = [], stars = [], backdrop;
const keys = new Set(), pointers = new Set();
const boostKeys = new Set(['Space', 'KeyW', 'ArrowUp']);
let rankedConnected = false;
let placement = null;
let casualAvailable = false;
const launchLabel=()=>'Launch flight';
const dailyAvailable=()=>dailyOffered({ranked:rankedConnected,casual:casualAvailable,watching,attemptedDay:dailyAttemptedDay});
let discordSdk = null;
let discordClientId=null,profileBusy=false;
let connecting = false;
let live=null, presence=null, presenceMode='', flightStartedAt=null;
let launchGraceFrames=0;
const STALL_PAUSE_S=2.5;
let watching=false, watchedStatus='connecting', watchedInput=0, lastWatchFrame=0, lastBroadcast=0;
let liveFlights=[], liveStatus='connecting';
const playback=new SnapshotPlayback();
// ---- Menus: lobby tabs, the Settings dialog and the small standings cards --------------------------
async function openGuide(){
  if(guide){guide.refresh();return;}
  if(guideLoading)return;
  $('instructions').hidden=true;
  guideLoading=true;
  try{
    const {mountGuide}=await import('./guide.mjs');
    guide=mountGuide({root:$('game-guide'),instructions:$('instructions'),panels:$('lobby-panels'),riderImage,reduced:()=>reduced,hangar:()=>shipPicker.hangar});
  }catch(error){
    console.error('Guide unavailable',error);
    $('game-guide').textContent='Could not load previews. Reopen Game Guide to retry.';
    $('instructions').hidden=false;
  }finally{guideLoading=false;}
}
function paintGuide(target,view,art,image,dt){
  const {run:demo,phase,season:theme,boost,boss}=view;
  const g=camera;
  visualTime+=dt;
  const t=visualTime;
  if(usePixi){
    gpu.render({run:demo,preview:true,mode:'playing',watching:!demo.alive,boost,flying:true,t,dt,phase,
      particles:[],comboUntil:0,rocket:image,rider:art,darkImages,season:theme});
  }else{
    ctx.save();
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.drawImage(backdrop,0,0,width,height);
    const look=beginCanvasWorld(ctx,g,demo,'playing');
    drawBlackHole(ctx,t,g,reduced,{}, {lane:false},tideStrength(demo,reduced),demo.time,seasonTheme(theme).hole);
    drawCourseLanes(ctx,g,look);
    for(const o of demo.objects)object(o,theme);
    for(const o of demo.crossers)object(o,theme);
    drawCourseCanvas(ctx,g,demo,'playing',t,reduced);
    drawDarkn1de(ctx,g,demo,darkImages,reduced);
    drawSpecial(ctx,g,demo,phase,reduced,false,theme);
    const size=rocketSize(g.r);
    ctx.translate(g.cx,g.cy-pilotRadius(demo)*g.r);
    if(demo.phase){ctx.strokeStyle='#beacff';ctx.beginPath();ctx.arc(0,0,size*.48,0,2*Math.PI);ctx.stroke();}
    ctx.rotate(Math.PI*.23);
    if(demo.alive)ctx.drawImage(image,-size/2,-size/2,size,size);
    ctx.restore();
  }
  // Copy the active game surface before the WebGL drawing buffer is discarded.
  // Widen the view for the boss and keep the incoming side in view on small screens.
  const w=Math.min(width,g.r*(boss?2.12:1.64)),h=w*target.canvas.height/target.canvas.width;
  const x=clamp(g.cx-w*(boss?.5:view.run.course.anomalies.includes('retro')?.61:.39),0,width-w);
  const y=clamp(g.cy-g.r*(boss?1.13:1.22),0,height-h);
  const sx=canvas.width/width,sy=canvas.height/height;
  target.drawImage(canvas,x*sx,y*sy,w*sx,h*sy,0,0,target.canvas.width,target.canvas.height);
}
const lobbyTabs=createTabs({list:$('lobby-tabs'),attr:'data-tab',onSelect:(tab,previous)=>{if(tab!==previous)$('lobby-panels').scrollTop=0;if(tab==='boards')syncRecords();if(tab==='howto')openGuide();}});
const settingsTabs=createTabs({list:$('settings-tabs'),attr:'data-stab'});
const settings=createDialog({layer:$('settings'),dialog:$('settings-dialog'),inert:[$('overlay')],initial:()=>settingsTabs.button});
$('open-settings').addEventListener('click',()=>settings.open($('open-settings')));
$('pause-settings').addEventListener('click',()=>settings.open($('pause-settings')));
for(const id of ['settings-close','settings-done'])$(id).addEventListener('click',()=>settings.close());
$('change-ship').addEventListener('click',()=>lobbyTabs.select('hangar',{focus:true}));
$('daily-top-link').addEventListener('click',()=>{selectBoard('daily');lobbyTabs.select('boards',{focus:true});});
// The Leaderboards tab exists only with a server board (not in casual play).
function setBoardsAvailable(on){setProp('leaderboard','hidden',!on);lobbyTabs.setHidden('boards',!on);}
// Every start button is disabled while a flight is being prepared.
function setStartBusy(busy){for(const id of ['launch','daily-launch','fly-again','retry'])$(id).disabled=busy;}
// The Play tab's "Today's Daily" card: the top three from the Daily board (hidden without one).
function renderDailyTop(){
  const data=rankedConnected?boardData('daily'):null,model=topRows(data,3);
  setProp('daily-top','hidden',!model);
  if(!model)return;
  const rows=model.rows.map(entry=>standingRow(entry,model.selfId,'daily'));
  if(model.self)rows.push(standingRow(model.self,model.selfId,'daily'));
  $('daily-top-rows').replaceChildren(...rows);
  setText('daily-top-note',!model.rows.length?'Nobody has flown today’s Daily Challenge yet.':data.self?'':'You have not flown today’s Daily Challenge yet.');
}
function refreshDailyTop(){return rankedConnected?fetchDaily().catch(()=>{}):Promise.resolve();}
// "Your records" on the Leaderboards tab: only numbers the client already has.
function syncRecords(){
  const rows=rankedConnected?recordsModel({scores:boardData('scores'),combos:boardData('combos'),stats:ticket?.casual?null:pilotStats}):[];
  setProp('records','hidden',!rows.length);
  $('records-list').replaceChildren(...rows.map(row=>{const box=document.createElement('div'),term=document.createElement('dt'),value=document.createElement('dd');box.dataset.record=row.id;term.textContent=row.term;value.textContent=row.value;box.append(term,value);return box;}));
}
onBoard(kind=>{
  if(kind==='daily'){renderDailyTop();if(mode==='intro')syncPlay();}
  if(mode==='dead')renderResultsBoard();
  if(kind==='scores'||kind==='combos')syncRecords();
});
// ---- Frame pacing, interpolation and adaptive quality (presentation only) ----
// The sim stays at a fixed 60 Hz; frames draw a blend of the last two ticks.
const interp=createInterpolator(FLIGHT_FIELDS), singles=createSingleBlender();
let simAlpha=1,hitstopUntil=0;
const refreshMeter=createRefreshMeter();
// A different screen may refresh at a different rate: measure it afresh.
let screenKey='';
function checkScreen(){
  const key=[screen.width,screen.height,screen.availLeft??0,screen.availTop??0,devicePixelRatio].join(',');
  if(screenKey&&key!==screenKey)resetRefresh(refreshMeter);
  screenKey=key;
}
let quality=null,lastRaf=0,lastRender=0,frameDivisorNow=1,forcedLowTier=false;
const perf=createPerfSampler();
const QUALITY_KEY='eh-quality',FPS_KEY='eh-fps-target';
function readChoice(key,options,fallback){try{const value=localStorage.getItem(key);return options.includes(value)?value:fallback;}catch{return fallback;}}
function saveChoice(key,value){try{localStorage.setItem(key,value);}catch{/* per-session only */}}
let qualityMode=readChoice(QUALITY_KEY,QUALITY_MODES,'auto'),fpsTarget=readChoice(FPS_KEY,FPS_TARGETS,'120');
let camera, holeCache=null;
const label=cachedLabel();
const localNumber=n=>n.toLocaleString();
const clockLabel=n=>`${Math.floor(n/60)}:${String(n%60).padStart(2,'0')}`;

function renderPilots(){
  const focused=document.activeElement?.dataset?.watchRun;
  $('live-pilots').replaceChildren(...liveFlights.map(f=>{
    const row=document.createElement('li'),info=document.createElement('span'),name=document.createElement('strong'),detail=document.createElement('small'),button=document.createElement('button');
    name.textContent=f.name;detail.textContent=`${statsCopy(f.stats)} · ${Math.floor(f.time)}s · ${Math.floor(f.score).toLocaleString()} points · ${f.status==='playing'?'Flying':f.status==='paused'?'Paused':'Connecting'}`;
    info.append(name,detail);button.textContent='Watch';button.disabled=['playing','ready','paused','preparing'].includes(mode);
    button.dataset.watchRun=f.runId;button.setAttribute('aria-label',`Watch ${f.name}`);button.addEventListener('click',()=>beginWatching(f.runId));row.append(info,button);return row;
  }));
  if(focused)for(const button of $('live-pilots').querySelectorAll('button'))if(button.dataset.watchRun===focused)button.focus({preventScroll:true});
  setText('live-count',liveFlights.length?`${liveFlights.length} ${liveFlights.length===1?'pilot':'pilots'}`:'');
  $('live-status').textContent=liveStatus==='connected'?(liveFlights.length?'Live scores are provisional until the flight is verified.':'No one is flying yet. Launch a flight for others to watch.'):
    liveStatus==='replaced'?'This Activity was opened elsewhere. Reconnect to Discord to watch here.':liveStatus==='unavailable'?'Live watching is unavailable. Ranked flights are still available.':'Connecting to live flights…';
}
function beginWatching(runId){
  if(profileBusy)return;
  if(['playing','ready','paused','preparing'].includes(mode))return;
  clearInput();live?.watch(runId);$('live-status').textContent='Joining the flight…';
}
function stopWatching(){
  live?.unwatch();playback.reset();watching=false;mode='intro';watchedStatus='connecting';run=createRun(LOBBY_SEED,0);courseHud.reset();flightHud.reset();
  $('watch-controls').hidden=true;$('viewer-count').hidden=true;$('watch-viewers').hidden=true;syncReactionBar();
  controlsKey='';$('best').hidden=false;canvas.setAttribute('aria-label',controlCopy(null).canvasLabel);
}
function liveMessage(message){
  if(message.type==='flights'){liveFlights=message.flights;renderPilots();return;}
  if(message.type==='reaction'){if(watching||ticket?.runId)reactions.show(message);return;}
  if(message.type==='viewers'){
    const target=watching?live?.target:ticket?.runId;
    if(!target||(message.runId&&message.runId!==target))return;
    const container=$(watching?'watch-viewers':'viewer-count');
    renderViewers(container,message,watching?'Watching this flight':'Watching your flight');
    container.hidden=false;return;
  }
  if(message.type==='watching'){
    watchedStats=message.stats||null;
    const continuing=watching;stopHudWarm();
    particles=[];death=null;revealPending=false;gpu?.resetTransient(visualTime);
    run=createRun(LOBBY_SEED,0);playback.reset();interp.reset();courseHud.reset();flightHud.reset();watchedCourse=false;watching=true;watchAlive=true;mode='watching';watchedStatus='connecting';lastWatchFrame=performance.now();accumulator=0;
    $('watch-name').textContent=`Watching ${message.name}`;$('watch-status').textContent='Joining flight…';
    setScreen(null);$('hud').hidden=false;$('pause').hidden=true;$('flight-controls').hidden=true;$('watch-controls').hidden=false;
    $('best').hidden=true;canvas.setAttribute('aria-label',`Live view of ${message.name}'s flight. Use Switch pilot or Leave view to return to the lobby.`);
    if(!continuing)$('watch-leave').focus({preventScroll:true});
    $('viewer-count').hidden=true;$('watch-viewers').hidden=true;syncReactionBar();void reactions.refresh();return;
  }
  if(message.type==='snapshot'&&watching){
    const state=snapshotForView(message);if(!state)return;
    watchedStatus=message.status;watchedInput=message.input;lastWatchFrame=performance.now();
    playback.push(state,watchedStatus,watchedInput,lastWatchFrame);
    run=playback.sample(lastWatchFrame).state;watchedCourse=true;
    $('watch-status').textContent=watchedStatus==='paused'?'Pilot paused':watchedStatus==='ready'?'Pilot preparing':watchedStatus==='dead'?`Flight ended · checking score…${live?.pilotId?' · following next run…':''}`:'Live · score awaiting verification';
    $('watch-charge').textContent=`${abilityName(run.course?.ship)} ${Math.floor(run.energy)}%`;syncHUD();return;
  }
  if(message.type==='status'&&watching){watchedStatus=message.status;$('watch-status').textContent='Pilot reconnecting…';return;}
  if(message.type==='verified'&&watching){
    watchedStats=message.result.stats||watchedStats;syncHUD();
    watchedStatus='verified';$('watch-status').textContent=`Verified · ${Math.floor(message.result.score).toLocaleString()} points${message.result.rank?` · server #${message.result.rank}`:''}${live?.pilotId?' · following next run…':''}`;
    return;
  }
  if(['ended','waiting'].includes(message.type)&&watching){watchedStatus='ended';$('watch-viewers').hidden=true;$('watch-status').textContent=message.type==='waiting'&&message.reason?message.reason:live?.pilotId?'Waiting for this pilot’s next flight…':message.reason||'Flight ended';syncReactionBar();return;}
  if(message.type==='error'){
    const text=message.message||'This flight is unavailable. Choose another pilot.';
    if(['unavailable','full'].includes(message.code)&&watching)backToLobby();
    if(watching)$('watch-status').textContent=text;else $('live-status').textContent=text;
  }
}
// ---- Spectator emoji reactions (presentation only) ----
const reactions=createReactionUI({$,storage:(()=>{try{return localStorage;}catch{return null;}})(),fetchCatalog:()=>api('/emojis'),send:emoji=>Boolean(live?.react(emoji))});
function syncReactionBar(){
  reactions.setAvailable(watching&&Boolean(live?.target)&&Boolean(live?.supports('reactions')));
  if(!watching&&!ticket?.runId)reactions.clear();
}
function setLiveStatus(status){
  liveStatus=status;renderPilots();syncReactionBar();
  if(watching&&status!=='connected'){watchedStatus='reconnecting';$('watch-viewers').hidden=true;$('watch-status').textContent='Live view reconnecting…';}
}
$('watch-leave').addEventListener('click',()=>backToLobby());
$('watch-switch').addEventListener('click',()=>{backToLobby();$('live-title').scrollIntoView({block:'center'});});
const format = n => Math.floor(n).toLocaleString();
const boosting = () => keys.size > 0 || pointers.size > 0;
// A press and release that both land between two frames (a tap during a slow frame or a
// stall) is owed to the sim as that many ticks of boost (at most the .1 s a frame may
// advance), so a long frame never drops a tap.
let boostPressAt=0,boostPressSeen=true,boostOwed=0;
function pressBoost(e){if(!boosting()&&mode==='playing'){boostPressAt=e.timeStamp;boostPressSeen=false;}}
function releaseBoost(e){if(!boosting()&&!boostPressSeen&&mode==='playing')boostOwed=clamp(Math.round((e.timeStamp-boostPressAt)/1000/DT),1,6);boostPressSeen=true;}
const readyPrompt = () => mobileControls.matches ? 'Tap the flight area when you are ready.' : 'Press Boost or Space when you are ready.';
function abandonTicket(){
  const old=ticket;ticket=null;
  if(old?.runId)void api(`/runs/${encodeURIComponent(old.runId)}/abandon`,{}).catch(()=>{});
}

// ---- Lobby: Play tab ----------------------------------------------------------------------------
// The Daily card (available, used, locked or unavailable) sits above the Free flight card; both
// can be flown while the Daily is open. Only the Daily button starts a Daily flight; Launch flight,
// Fly again, Restart run and R always start an ordinary flight.
function syncPlay(){
  const state=dailyCardState({ranked:rankedConnected,casual:casualAvailable,offered:dailyAvailable()}),open=state==='available'||state==='used';
  $('daily-card').dataset.state=state;
  setProp('daily-launch','hidden',state!=='available');
  setText('daily-note',DAILY_NOTES[state]);
  setText('daily-prize',dailyPrizeHeadline());setProp('daily-prize','hidden',!open);
  setText('daily-reset',open?dailyReset():'');
  const board=boardData('daily'),self=state==='used'&&rankedConnected?board?.self:null;
  const standing=self?`Your best today ${points(self.score)} · #${self.rank} of ${points(board.pilots)}`:'';
  setText('daily-standing',standing);setProp('daily-standing','hidden',!standing);
  const course=state==='available'?forecast.current:null,model=forecastModel(course);
  renderDailyForecast(course);
  setText('daily-eyebrow',`Today’s Daily${model?.weekday?` · ${model.weekday}`:''}`);
  // Once the Daily is not on offer, Launch flight is the lobby's main action.
  $('launch').classList.toggle('primary',state!=='available');
  setProp('ship-of-day','hidden',!model?.ship);
  if(model?.ship)setText('ship-of-day',`Ship of the day: ${model.ship.name}. Everyone flies it on today’s Daily, owned or not.`);
  syncAbilityCopy(shipPicker.ship);syncFreeCard(shipPicker.ship);
}
// The Free flight card shows the equipped ship (the one Launch flight flies).
let freeShip=-1;
function syncFreeCard(ship){
  ship=ship|0;if(ship===freeShip)return;freeShip=ship;
  setText('free-title',`Flying the ${shipName(ship)}`);setText('free-line',abilityName(ship));
  $('free-art').querySelector('img').src=ART_DIR+shipArtSrc(ship);
}
function syncBankChip(hangar){
  guide?.updatePrices(hangar);
  const chip=bankChip(hangar);setProp('bank-chip','hidden',!chip);
  if(chip){setText('bank-value',chip.text);setAttr('bank-chip','aria-label',chip.label);setAttr('bank-chip','title',chip.label);}
}
// The How to play tab's ability card names the equipped ship's ability.
function syncAbilityCopy(ship){
  ship=ship|0;if(ship===abilityShip)return;abilityShip=ship;
  const name=abilityName(ship);
  setText('ability-name',name);setText('ability-key',`Shift for ${name}.`);setText('ability-rule',abilityRule(ship));setText('ability-tap',name);
}
// Today's forecast under the Daily button; the server may send no course (null).
let shownForecast;
function renderDailyForecast(course){if(shownForecast===course)return;shownForecast=course;renderForecast($('daily-forecast'),course);}
// The forecast is kept with its UTC day; after 00:00 UTC it is dropped and today's is fetched.
const forecast=createForecastStore({refresh:()=>{if(rankedConnected)fetchDaily().catch(()=>{});}});
onDailyCourse(course=>{forecast.set(course);syncPlay();});
// The Daily button returns at 00:00 UTC without reopening the Activity.
setInterval(()=>{forecast.tick();if(['intro','dead'].includes(mode))syncPlay();},30_000);
// The API verifies with its own engine copy: a different version or engine hash
// means ranked flights could not be verified, so only casual play is offered and
// no ranked or Daily ticket is ever requested.
function applyEngineCheck(config){
  const mismatch=engineMismatch(config);if(!mismatch||casualAvailable)return false;
  rankedConnected=false;setRankedAvailable(false);casualAvailable=true;
  setConnectionState('outdated',errorText('invalid_version'));
  return true;
}
function setConnectionState(state, detail = ''){applyConnectionState(state,detail);syncPlay();renderDailyTop();syncRecords();}
function applyConnectionState(state, detail = '') {
  $('install-bot').hidden=!['install','casual'].includes(state);
  $('connection-retry').textContent=['install','casual'].includes(state)?'Check again':'Retry Discord connection';
  if(state==='casual'){
    $('connection-note').textContent='Play for fun here. For server leaderboards, record posts, and live spectating, ask an admin to add Acosmibot. After installation, choose Check again.';
    $('launch').disabled=false;$('launch').textContent=launchLabel();$('connection-retry').hidden=false;setBoardsAvailable(false);return;
  }
  if(state==='install'){
    $('connection-note').textContent=detail;$('launch').disabled=true;$('launch').textContent='Add Acosmibot to play';
    $('connection-retry').hidden=false;setBoardsAvailable(false);return;
  }
  if (state === 'ready') { setBoardsAvailable(true);$('connection-note').textContent=''; $('launch').disabled=false; $('launch').textContent=launchLabel(); $('connection-retry').hidden=true; return; }
  if (state === 'external') { $('connection-note').textContent='Launch Event Horizon from Discord to start a flight.'; $('launch').disabled=true; $('launch').textContent='Launch from Discord'; $('connection-retry').hidden=true; return; }
  if (state === 'outdated') { $('connection-note').textContent=detail; $('launch').disabled=false; $('launch').textContent='Fly for fun'; $('connection-retry').hidden=true; $('install-bot').hidden=true; setBoardsAvailable(false); return; }
  if (state === 'error') { $('connection-note').textContent=detail || 'Could not verify your Discord session. Retry the connection to rank flights.'; $('launch').disabled=true; $('launch').textContent='Ranked flight unavailable'; $('connection-retry').hidden=false; return; }
  $('connection-note').textContent='Verifying your Discord session and server standings…'; $('launch').disabled=true; $('launch').textContent='Connecting to Discord…';
}
async function fetchConfig() { const controller=new AbortController(), timeout=setTimeout(()=>controller.abort(),8000); try { const response=await fetch('/api/event-horizon/config',{signal:controller.signal}); if(!response.ok)throw new Error(`Configuration request failed (${response.status})`); return await response.json(); } finally { clearTimeout(timeout); } }
async function connectDiscord(approvedAuthorization=null) {
  if(connecting)return;
  connecting=true;
  presence=null;presenceMode='';
  live?.stop();live=null;
  $('live-lobby').hidden=true;
  $('connection-retry').disabled=true;
  setConnectionState('loading'); setSession(null); setRankedAvailable(false); rankedConnected=false;casualAvailable=false;
  void shipPicker.setSession({canBuy:false});
  try {
    const config=await fetchConfig(); applySeasonAvailability(config.seasons); setDailyPrizes(config.dailyPrizes); if(!config?.enabled)throw new Error('Event Horizon is not available right now. Please try again later.');
    const clientId=config.clientId || import.meta.env.VITE_DISCORD_CLIENT_ID; if(!clientId)throw new Error('This Activity is missing its public Discord client ID.');
    discordClientId=clientId;
    if(!approvedAuthorization){
      discordSdk=new DiscordSDK(clientId);
      await Promise.race([discordSdk.ready(),new Promise((_,reject)=>setTimeout(()=>reject(new Error('Discord did not respond in time. Open Event Horizon from the Discord app and retry.')),12000))]);
    }
    // Keep launch on the original identity grant. Optional Rich Presence must
    // not escalate permissions and interrupt every Activity launch with consent.
    const authorization=approvedAuthorization || await discordSdk.commands.authorize({client_id:clientId,response_type:'code',state:'',prompt:'none',scope:['identify']});
    const {code}=authorization;
    const authController=new AbortController();
    const authTimeout=setTimeout(()=>authController.abort(),35_000);
    let response;
    try { response=await fetch('/api/event-horizon/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code,instanceId:discordSdk.instanceId}),signal:authController.signal}); }
    catch(error) { if(error?.name==='AbortError')throw new Error('Discord verification took too long. Check your connection and retry.'); throw error; }
    finally { clearTimeout(authTimeout); }
    if(!response.ok)throw await flightError(response);
    const auth=await response.json(); if(!auth?.accessToken||(!auth?.sessionToken&&auth.playMode!=='casual'))throw new Error('Discord verification returned an incomplete session.');
    const discordAuth=await discordSdk.commands.authenticate({access_token:auth.accessToken});
    casualAvailable=auth.playMode==='casual';setSession(auth.sessionToken);setRankedAvailable(!casualAvailable);rankedConnected=!casualAvailable;
    dailyAttemptedDay=attemptedFromAuth(auth.daily);forecast.set(auth.daily?.course??null,auth.daily?.challengeDate);
    if(!applyEngineCheck(config)){setConnectionState(casualAvailable?'casual':'ready');$('load-error').hidden=true;void shipPicker.setSession({canBuy:rankedConnected});if(!casualAvailable){void refreshDailyTop();await refreshBoard();}}
    else void shipPicker.setSession({canBuy:false});
    if(discordAuth?.scopes?.includes('rpc.activities.write'))presence=new Presence(discordSdk);
    $('live-lobby').hidden=!config.watchEnabled||casualAvailable;
    if(config.watchEnabled&&!casualAvailable){live=new LiveClient({api,onMessage:liveMessage,onStatus:setLiveStatus});live.start();}
  } catch(error) { const external=window.self===window.top; setConnectionState(error.code==='bot_not_installed'?'install':external?'external':'error',error instanceof Error?error.message:'Could not connect to Discord.'); }
  finally { connecting=false;$('connection-retry').disabled=false; }
}

// Heat as a percentage of this hull's limit (a ship or Glass Hull may overheat below 100).
const heatLevel=run=>run.heat*100/(run.rules?.heatMax??100);
function geo() {
  return camera;
}
function point(radius, angle = 0) {
  const g = geo(); return { x: g.cx + Math.sin(angle) * radius * g.r, y: g.cy - Math.cos(angle) * radius * g.r };
}
function resize() {
  const nextWidth=canvas.clientWidth,nextHeight=canvas.clientHeight;
  // Discord may collapse the iframe while the Activity is minimized. Keep the
  // last valid scene instead of allocating zero-sized filtered render targets.
  if(disposed||document.hidden||nextWidth<1||nextHeight<1)return;
  checkScreen();
  width = nextWidth; height = nextHeight;
  camera=flightCamera(width,height);holeCache=null;
  ratio = Math.min(devicePixelRatio || 1, reduced ? 1.25 : 2);
  if(!usePixi){canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);}
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  stars = Array.from({ length: reduced ? 90 : 230 }, (_, i) => ({
    x: Math.sin(i * 93.13) * .5 + .5, y: Math.cos(i * 17.47) * .5 + .5,
    size: .4 + (i % 4) * .35, phase: i * .84, layer: 1 + i % 3,
  }));
  backdrop = document.createElement('canvas'); backdrop.width = Math.ceil(width); backdrop.height = Math.ceil(height);
  const b = backdrop.getContext('2d',{willReadFrequently:true});
  paintBackdrop(b,width,height,season);
  gpu?.resize({width,height,ratio,deviceRatio:devicePixelRatio||1,camera,reduced,backdrop,stars,season});
  placeLaunchCard();
  if(quality)restartQuality(quality,performance.now());
}
const resizeObserver=new ResizeObserver(resize);resizeObserver.observe(canvas);

function message(text, seconds = 1.6, tone = '') { showToast($('toast'),text,{seconds,tone,animate:!reduced}); toastUntil = visualTime + seconds; }
// Visual-only randomness (Math.random) is fine here: particles never reach the sim.
function burst(x,y,color,count=16,{speed=150,sparks=.6,ring=0,smoke=0,bits=0}={}) {
  if (reduced) count = Math.min(count, 6);
  for(let i=0;i<count;i++) {
    const a=Math.random()*Math.PI*2, v=30+Math.random()*speed, spark=Math.random()<sparks;
    particles.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,life:.35+Math.random()*.55,max:.9,color,
      size:spark?1.2+Math.random()*1.8:1+Math.random()*3,kind:spark?'spark':'glow',drag:spark?2.4:1.2});
  }
  if(!reduced&&ring)particles.push({x,y,vx:0,vy:0,life:.5,max:.5,color,size:ring,kind:'ring'});
  if(!reduced)for(let i=0;i<smoke;i++){const a=Math.random()*Math.PI*2,v=10+Math.random()*40;
    particles.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,life:.9+Math.random()*.8,max:1.7,color:seasonTheme(season).fx.smoke,size:14+Math.random()*22,kind:'smoke',drag:1.5});}
  // Seasonal debris: themed pieces tumble out of near-misses and break-ups.
  const variants=reduced||!usePixi?0:seasonBitCount(season);
  for(let i=0;i<bits&&variants;i++){const a=Math.random()*Math.PI*2,v=60+Math.random()*speed;
    particles.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,life:.7+Math.random()*.6,max:1.3,color,size:9+Math.random()*7,kind:'bit',variant:Math.floor(Math.random()*variants),rot:a,spin:(Math.random()-.5)*10,drag:1.8});}
  compactParticles(particles,particleCap());
}
function retrigger(id,className){const node=$(id);node.classList.remove(className);void node.offsetWidth;node.classList.add(className);}
function showBanner(kicker,title,cue,kind){
  const node=$('phase-banner');
  node.querySelector('.banner-kicker').textContent=kicker;node.querySelector('.banner-title').textContent=title;node.querySelector('.banner-cue').textContent=cue;
  node.dataset.kind=kind;node.hidden=false;retrigger('phase-banner','show');
  clearTimeout(bannerTimer);bannerTimer=setTimeout(()=>{node.hidden=true;node.classList.remove('show');},2700);
}
function hideBanner(){clearTimeout(bannerTimer);$('phase-banner').hidden=true;$('phase-banner').classList.remove('show');}
function countUpFinal(value){
  finalTarget=value;const started=performance.now(),token=++finalAnim,duration=reduced?0:900;
  const tick=now=>{if(token!==finalAnim)return;const p=duration?Math.min(1,(now-started)/duration):1;
    $('final-score').textContent=format(finalTarget*easeOutCubic(p));if(p<1)requestAnimationFrame(tick);else{$('final-score').textContent=format(finalTarget);finalAnim++;}};
  requestAnimationFrame(tick);
}
function clearInput() { keys.clear(); pointers.clear(); dashQueued=false; boostOwed=0; boostPressSeen=true; $('boost').classList.remove('active'); }
function syncHUD() {
  const counts=watching?watchedStats:pilotStats;
  const countText=statsCopy(counts)+(localDeathPending&&!watching?' · +1 pending':'')+(ticket?.casual&&!watching?' · this visit':'');
  setText('pilot-counts',countText);
  if(!watching)setText('result-counts',countText);
  syncControls();
  // A spectator's HUD waits for the first snapshot instead of showing the placeholder course.
  if((watching&&!watchedCourse)||$('hud').hidden)courseHud.hide();else courseHud.update(run);
  shownScore=watching?run.score:rollToward(shownScore,run.score,frameMs/1000);
  // The Glass Hull curse lowers the heat limit, so the gauge and warnings read against it.
  const heatMax=run.rules?.heatMax??100,heatPct=clamp(run.heat/heatMax*100,0,100);
  setText('run-time',label('time',Math.floor(run.time),clockLabel));
  const pulseReady=resonanceReady(run),dashReady=run.energy>=100||pulseReady;
  // Score, multiplier, heat gauge, combo meter and Phase Shift visuals (hud-fx.mjs).
  if(flightHud.update(run,{score:shownScore,best,watching,dashReady,pulseReady,season})==='record'&&mode==='playing'){message('NEW PERSONAL BEST',2.2,'gold');sound.play('best');}
  const mobileDash=mobileControls.matches;
  setProp('dash','disabled',!dashReady);
  const button=abilityButton(run.course?.ship);setText('dash-label',button.label);
  setAttr('dash','aria-label',pulseReady?'Resonance Pulse ready':dashReady?button.ready:button.charging);
  setText('charge',(run.charge??0)>0?'CHARGING':pulseReady?'PULSE · SHIFT':mobileDash?(dashReady?'READY':`${Math.floor(run.energy)}%`):(dashReady?'READY · SHIFT':`${Math.floor(run.energy)}% · COLLECT SHARDS`));
  $('boost').classList.toggle('active',boosting());
  $('boost').classList.toggle('heat-warning',heatPct>=65);
  if(heatPct<50)heatWarning=0;
  if(mode==='playing'&&heatPct>=80&&heatWarning<2){
    heatWarning=2;message(controls.critical,2.5,'warn');sound.play('warning',{critical:true});haptic([30,40,30],!reduced);
  }else if(mode==='playing'&&heatPct>=65&&heatWarning<1){
    heatWarning=1;message(controls.coolHint,2,'warn');sound.play('warning');
  }
}
// ---- v13 course feedback (copy and mapping live in course-events.mjs) ----
// live=false is the crash replay: sights and sounds only, no log, toasts or haptics.
function presentCourseEvent(e,live){
  const fb=eventFeedback(e,run);if(!fb)return;
  if(live)logEvent(flightLog,e);
  if(fb.toast&&live)message(fb.toast.text,fb.toast.seconds,toastTone(e));
  if(fb.sound)sound.play(...fb.sound);
  if(fb.haptic&&live&&!watching)haptic(fb.haptic,!reduced);
  if(fb.juice){
    const j=fb.juice;if(j.trauma)addTrauma(juice,j.trauma);
    punch(juice,{flash:j.flash||0,color:j.color||null,chroma:j.chroma||0,zoom:j.zoom||0,speedLines:j.speedLines||0});
    if(j.shock){const p=point(pilotRadius(run));shockwave(juice,p.x,p.y,j.shock,visualTime);}
  }
  if(fb.burst){const at=fb.burst.at==='pilot'?point(pilotRadius(run)):point(fb.burst.at.radius,fb.burst.at.angle);burst(at.x,at.y,fb.burst.color,fb.burst.count,{speed:200,sparks:.8,ring:fb.burst.ring});}
  if(fb.feed&&live)courseHud.feed(fb.feed);
  if(fb.announce&&live)$('phase-status').textContent=fb.announce;
}
// Control words follow the white hole and any inversion (anomaly or Darkn1de).
function syncControls(){
  const key=`${!!run.rules?.whitehole}|${run.rules?isInverted(run):false}|${run.course?.ship}`;
  if(key===controlsKey)return;
  controlsKey=key;controls=controlCopy(run);
  const boost=$('boost');boost.querySelector('strong').textContent=controls.holdTitle;boost.querySelector('small').textContent=controls.holdHint;
  $('flight-tip').replaceChildren(controls.tip,document.createElement('br'),`${controls.abilityTip} \u00a0 ESC · PAUSE`);
  setText('zone',controls.zone);
  if(!watching)canvas.setAttribute('aria-label',controls.canvasLabel);
}
// The ready screen: the course card stays under the ship until the pilot presses, then
// a 3-2-1 count runs and the flight starts. Nothing here touches the simulation.
function showLaunchCard(announce=true){
  const model=courseCardModel(run.course,ticket?.casual?'casual':flightMode);
  clearTimeout(cardTimer);showCourseCard($('course-card'),model,{reduced});placeLaunchCard();
  $('phase-status').textContent=`Course: ${model.summary}`;
  if(announce)sound.play('courseReveal');
}
function placeLaunchCard(){
  const card=$('course-card'),count=$('countdown');if(card.hidden&&count.hidden)return;
  const shipY=point(pilotRadius(run)).y,shipSize=rocketSize(geo().r),top=node=>`${belowShip({shipY,shipSize,areaHeight:height,boxHeight:node.offsetHeight})}px`;
  if(!card.hidden)card.style.setProperty('--card-top',top(card));
  if(!count.hidden)count.style.setProperty('--count-top',top(count));
}
function hideLaunchCard(fade=false){
  const card=$('course-card');clearTimeout(cardTimer);
  if(!fade||reduced||card.hidden){hideCourseCard(card);return;}
  card.classList.add('leave');cardTimer=setTimeout(()=>hideCourseCard(card),240);
}
const launchCount=createCountdown({
  onTick(n){const node=$('countdown');node.hidden=false;node.querySelector('strong').textContent=String(n);node.classList.remove('tick');void node.offsetWidth;node.classList.add('tick');sound.play('count');},
  onGo(){$('countdown').hidden=true;sound.play('count',{go:true});armFlight();},
});
function beginCountdown(){
  if(mode!=='ready'||gpu?.lost||launchCount.running)return;
  sound.unlock();hideLaunchCard(true);setText('toast','');toastUntil=0;
  $('phase-status').textContent='Flight starts in 3 seconds.';
  sound.countdown();launchCount.start();placeLaunchCard();
}
// Leaving the ready screen any other way (pause, lobby, a new flight) drops the count.
function leaveReady(){launchCount.cancel();$('countdown').hidden=true;hideLaunchCard();}
async function start(nextMode='standard') {
  if(usePixi&&(!gpu||gpu.lost))return;
  if(profileBusy)return;
  if(mode==='preparing')return;
  stopHudWarm();leaveReady();
  if(watching)stopWatching();
  sound.unlock();
  revealPending=false;death=null;hideBanner();endKillcam(false);
  $('pause').hidden=false;$('watch-controls').hidden=true;syncReactionBar();
  const generation=++runGeneration;clearInput();
  // Completed submissions keep their receipt; only abandon unfinished flights.
  if(mode==='paused'||mode==='ready'||mode==='playing')abandonTicket();
  mode='preparing';ticket=null;replay=[];pendingSubmission=null;
  setStartBusy(true);
  $('launch').textContent='Preparing flight…';
  if(!rankedConnected&&!casualAvailable){mode='intro';setConnectionState('error','Reconnect to Discord before starting a flight.');return;}
  try{
    flightMode=casualAvailable||nextMode!=='daily'||!dailyAvailable()?'standard':'daily';
    // Casual flights roll their own seed with the picked ship in its low bits (dev ?eh= may force a course).
    if(casualAvailable)ticket=(import.meta.env.DEV?devLab?.casualTicket(shipPicker.ship):null)??{casual:true,seed:casualSeed(shipPicker.ship,crypto.getRandomValues(new Uint32Array(1))[0]),flags:0,version:ENGINE_VERSION,maxTicks:36000};
    else{
      await boardReady;ticket=await api('/runs',runRequest(flightMode,shipPicker.ship));
      if(!ticket?.runId||ticket.version!==ENGINE_VERSION)throw new Error('The game has updated. Close and reopen the Activity before flying.');
      // Starting the Daily uses today's one attempt, even if the flight is left unfinished.
      if(flightMode==='daily')dailyAttemptedDay=ticket.challengeDate||utcDay();
    }
  }catch(error){
    // Another device or an earlier visit already used today's Daily.
    if(error?.code==='daily_used')dailyAttemptedDay=utcDay();
    // The server refused the ship (the lobby's hangar was stale): re-read it, which
    // falls back to the Wayfarer unless the ship is owned after all.
    if(error?.code==='ship_locked')void shipPicker.refresh();
    abandonTicket();mode='intro';setStartBusy(false);
    // A flight started from the results or the pause card reports its error on the Play tab.
    if($('overlay').hidden||$('overlay').dataset.screen!=='lobby')backToLobby();
    $('load-error').hidden=false;$('load-error').textContent=error.message||'Could not start a ranked flight.';
    if(needsReconnect(error)){rankedConnected=false;setConnectionState('error',$('load-error').textContent);}
    else{setConnectionState('ready');$('connection-retry').hidden=error.code!=='active_run_limit';}
    return;
  }
  if(generation!==runGeneration)return;
  $('launch').disabled=false;setStartBusy(false);
  if(ticket.casual){casualStats.attempts++;pilotStats={...casualStats};}else pilotStats=ticket.stats||null;
  localDeathPending=false;
  run=createRun(...runArgs(ticket));runMaxCombo=0;interp.reset();singles.reset();resetPerfSampler(perf);
  flightLog=createFlightLog();courseHud.reset();flightHud.reset();controlsKey='';
  setProp('mode-badge','hidden',flightMode!=='daily');
  if(flightMode==='daily')setText('mode-badge',`DAILY CHALLENGE · ${ticket.challengeDate||new Date().toISOString().slice(0,10)}`);
  $('phase-status').textContent='';
  mode='ready'; accumulator=0; last=performance.now(); particles=[]; best=Math.max(best,ticket.casual?0:verifiedBest()); savedBest=best; shake=0; heatWarning=0; shownScore=0;
  $('viewer-count').hidden=true;live?.setRun(ticket.runId);renderPilots();flightStartedAt=null;syncPlay();
  $('resubmit').hidden=true;
  setScreen(null); $('hud').hidden=false; $('flight-controls').hidden=false;
  $('pause').disabled=false; syncHUD();
  message(readyPrompt(),3600);
  sound.play('launch');
  showLaunchCard();
  if(import.meta.env.DEV)devLab?.afterStart();
}
function armFlight(){
  if(mode!=='ready'||gpu?.lost)return;
  sound.unlock();
  mode='playing';accumulator=0;last=performance.now();launchGraceFrames=2;
  flightStartedAt=Math.floor(Date.now()/1000);
  leaveReady();
  message(controls.armed,4);
}
// ---- Overlay screens: the lobby, the pause card and the results -----------------------------------
// null hides the overlay (flight, spectating, crash replay). The Settings dialog belongs to the
// lobby and the pause card, so it closes with them.
function setScreen(name){
  const overlay=$('overlay');
  if(!name||(name!=='lobby'&&name!=='pause'))settings.close({restore:false});
  overlay.hidden=!name;if(name)overlay.dataset.screen=name;
}
function showOverlay(screen) {
  clearInput(); setScreen(screen); $('overlay').classList.remove('placed','champion');
  $('flight-controls').hidden=true; $('hud').hidden=true;
  $('pause').disabled=true; $('toast').textContent=''; hideBanner(); courseHud.hide(); leaveReady();
}
function pause() {
  if(mode!=='playing'&&mode!=='ready')return;
  const daily=flightMode==='daily'&&!ticket?.casual,ship=run.course?.ship|0;
  leaveReady();mode='paused'; showOverlay('pause');
  // Restarting a Daily would forfeit it, so a paused Daily offers only Resume, Settings or Quit, with the warning.
  const model=pauseModel({daily,ship,time:run.time,score:run.score});
  setText('pause-mode',model.eyebrow);setText('pause-stats',model.stats);setText('pause-ability',abilityName(ship));
  setProp('retry','hidden',!model.restart);setText('pause-warning',model.warning);setProp('pause-warning','hidden',!model.warning);
  $('resume').focus({preventScroll:true});
}
function resume() {
  if(gpu?.lost)return;
  clearInput(); mode=run.time===0?'ready':'playing'; accumulator=0; last=performance.now();
  setScreen(null); $('hud').hidden=false; $('flight-controls').hidden=false; $('pause').disabled=false;
  message(mode==='ready'?readyPrompt():'Flight resumed',mode==='ready'?3600:1);
  if(mode==='ready')showLaunchCard(false);
}
// The death sequence plays for about a second before results; submission starts at once.
function finish(immediate=false) {
  if(mode==='dead')return;
  // A finished sprint is not a death: no crash, no death count (the server agrees: completed:true).
  const done=completed(run);
  if(ticket?.casual){if(!done)casualStats.deaths++;pilotStats={...casualStats};}else localDeathPending=!done;
  syncHUD();hideLaunchCard();
  mode='dead';if(done)completeFx();else{crashFx();haptic([60,40,90],!reduced);}
  best=Math.max(best,Math.floor(run.score));
  clearInput();$('flight-controls').hidden=true;$('pause').disabled=true;
  $('final-score').textContent='0';finalTarget=run.score;
  renderTiles(resultTiles({survival:run.time,nearMisses:run.nearMisses,chain:runMaxCombo,shards:run.shards}));
  $('crash-replay').hidden=done||replay.length<2;
  renderResultLines($('course-summary'),resultLines(run,flightLog));$('weekly-result').hidden=true;
  $('record').textContent=Math.floor(run.score)>savedBest?'New personal best pending verification.':'Press R to fly again.';
  $('rank-result').textContent='Checking your flight replay…';
  placement=ticket?.casual?null:predictPlacement(currentBoard(),run.score);
  if(ticket?.casual){
    $('rank-result').textContent='Played for fun · score saved for this screen only.';
    $('record').textContent=Math.floor(run.score)>savedBest?'New best this visit.':'';
    pendingSubmission=null;
  } else { pendingSubmission={ticket,inputs:replay.slice(),generation:runGeneration};void submitResult(pendingSubmission); }
  revealPending=true;revealAt=performance.now()+(reduced?200:1150);
  syncPlay();
  sendFlightPerf();
  if(immediate)revealResults();
}
// The crash burst for the live death and for the crash replay. Visual and audio only.
function crashFx(){
  const p=point(pilotRadius(run)); shake=reduced?0:12;
  // Falling in (or being thrown out by a white hole) stretches the ship; a hit breaks it up.
  const edge=edgeDeath(run),fell=!!edge;
  death={t0:visualTime,x:p.x,y:p.y,fell,out:edge==='out'};
  const fx=seasonTheme(season).fx;
  burst(p.x,p.y,fx.death,fell?30:70,{speed:fell?120:260,sparks:.7,ring:fell?0:170,smoke:fell?0:8,bits:fell?0:12});
  if(!fell)burst(p.x,p.y,fx.deathCore,24,{speed:360,sparks:1});
  addTrauma(juice,fell?.5:.9);punch(juice,{flash:fell?.22:.55,color:fell?[1,.55,.3]:[1,.85,.7],chroma:1.2,zoom:.05});
  shockwave(juice,p.x,p.y,1.2,visualTime);juice.slowUntil=reduced?0:visualTime+.9;
  sound.play('death');
}
// The triumphant end of a sprint: the 'finish' event already played its sound, burst and haptic.
function completeFx(){
  death=null;shake=0;
  const p=point(pilotRadius(run));shockwave(juice,p.x,p.y,.8,visualTime);juice.slowUntil=reduced?0:visualTime+.6;
}
// After a completed sprint the ship flies on with a gold exhaust (juice.mjs victoryPose).
const victoryClock=createVictoryClock();
function victoryTrail(){
  const age=victoryClock(won(run),visualTime);
  if(age<0||reduced||Math.random()>.7)return age;
  const p=point(pilotRadius(run)),size=rocketSize(geo().r),[sx,sy]=pilotRider().sparks,dy=victoryPose(age,geo().r).dy;
  particles.push({x:p.x+size*sx,y:p.y+dy+size*sy,vx:-150-Math.random()*110,vy:20+Math.random()*50,life:.45,max:.45,color:Math.random()<.5?COLORS.finish:'#fff6d8',size:1+Math.random()*1.6,kind:'spark',drag:1});
  return age;
}
// Near-miss, graze, and lost-combo presentation, shared by live flight and the crash replay.
function comboEvent(e,live){
  if(e.type==='near'||e.type==='graze'){
    const razor=e.grade==='razor';
    comboTitle=e.type==='graze'?'PHASE GRAZE':razor?'RAZOR CLOSE':'CLOSE CALL';
    comboText=`${e.combo}× COMBO${razor?' · +2':''}`;comboUntil=visualTime+1.3;
    if(e.type==='graze')sound.play('graze',{combo:e.combo});
    else{sound.play('near',{combo:e.combo});if(razor)sound.play('razor',{combo:e.combo});}
    const p=point(pilotRadius(run));burst(p.x,p.y,e.type==='graze'?'#b9a6ff':seasonTheme(season).fx.near,razor?16:10,{speed:razor?240:180,sparks:1,bits:2});
    punch(juice,{chroma:razor?.8:.5,speedLines:razor?1:.7});if(live)haptic(razor?[12,20,12]:12,!reduced);
  }
  if(e.type==='combo-lost'&&e.combo>=3){
    if(live)message(`COMBO LOST · ${e.combo}×`,1.3,'warn');
    sound.play('comboLost',{combo:e.combo});
  }
}
function beginKillcam(){
  if(mode!=='dead'||killcam||revealPending||!ticket||replay.length<2)return;
  const inputs=replay.slice(),start=Math.max(0,inputs.length-KILLCAM_TICKS),state=createRun(...runArgs(ticket));
  for(let i=0;i<start&&state.alive;i++){const bits=inputs[i];step(state,{boost:!!(bits&1),dash:!!(bits&2)});}
  killcam={inputs,index:start,state,saved:run,savedDeath:death,acc:0,input:0,hold:0,ended:false};
  run=state;death=null;particles=[];comboUntil=0;flightHud.reset();interp.reset();
  clearInput();setScreen(null);$('hud').hidden=false;$('killcam-bar').hidden=false;$('toast').textContent='';
  syncHUD();$('killcam-skip').focus({preventScroll:true});
}
function advanceKillcam(dt){
  const k=killcam;
  if(k.ended){k.hold-=dt;if(k.hold<=0)endKillcam(true);return;}
  k.acc+=dt*KILLCAM_SPEED;
  while(k.acc>=DT&&k.index<k.inputs.length&&k.state.alive){
    const bits=k.inputs[k.index++];k.input=bits;k.acc-=DT;
    interp.capture(k.state);step(k.state,{boost:!!(bits&1),dash:!!(bits&2)});
    for(const e of k.state.events){
      comboEvent(e,false);
      if(e.type==='shard'){const p=point(e.radius,e.angle);burst(p.x,p.y,'#7df4ff',12,{speed:120,sparks:.8,ring:46});}
      if(e.type==='dash'){const p=point(pilotRadius(run));burst(p.x,p.y,'#b9a6ff',30,{speed:220,ring:140});sound.play('dash');}
      if(e.type==='death')crashFx();
      presentCourseEvent(e,false);
    }
  }
  syncHUD();
  if(!k.state.alive||k.index>=k.inputs.length){k.ended=true;k.hold=1.6;}
}
// restore=true returns to the results screen; otherwise the caller takes over the screen.
function endKillcam(restore){
  if(!killcam)return;
  const k=killcam;killcam=null;$('killcam-bar').hidden=true;
  run=k.saved;death=k.savedDeath;particles=[];comboUntil=0;flightHud.reset();interp.reset();
  if(restore){presentResults();$('final-score').textContent=format(finalTarget);$('crash-replay').focus({preventScroll:true});}
}
// A top-ten server placement replaces the ORBIT LOST headline; #1 gets the full treatment.
function showPlacement(){
  const overlay=$('overlay'),was=overlay.classList.contains('champion')?1:overlay.classList.contains('placed')?2:0;
  overlay.classList.toggle('placed',placement!=null);overlay.classList.toggle('champion',placement===1);
  const cause=completed(run)?completeDescription(run,flightLog):seasonalCopy(run.cause,season);
  if(placement==null){$('screen-title').textContent=resultHeading(run,seasonTheme(season).lost);$('screen-description').textContent=cause;return;}
  const copy=placementCopy(placement);
  $('screen-title').textContent=copy.title;$('screen-description').textContent=`${copy.lead} ${cause}`;
  if(!reduced)retrigger('screen-title','placed-in');
  if(placement===1&&was!==1){sound.play('champion');haptic([40,30,40,30,160],!reduced);}
}
function presentResults(){
  showOverlay('results');
  showPlacement();
  setText('results-mode',modeName(flightMode==='daily'&&!ticket?.casual));
  renderResultsBoard();syncPlay();
  $('fly-again').focus({preventScroll:true});
}
// The four stat tiles (local numbers first, then the verified result's).
function renderTiles(tiles){
  $('run-stats').replaceChildren(...tiles.map(tile=>{const box=document.createElement('div'),term=document.createElement('dt'),value=document.createElement('dd');
    box.className='tile';box.dataset.tile=tile.id;term.textContent=tile.label;value.textContent=tile.value;box.append(term,value);return box;}));
  $('run-stats').setAttribute('aria-label',`Flight stats: ${tilesText(tiles)}`);
}
// The results card's standings: today's Daily after a Daily, else the all-time top scores:
// the top three, then the pilot's own row when placed below them. Casual flights have no board.
function renderResultsBoard(){
  const daily=flightMode==='daily'&&!ticket?.casual,kind=daily?'daily':'scores';
  const data=ticket&&!ticket.casual&&rankedConnected?boardData(kind):null,entries=Array.isArray(data?.entries)?data.entries:[];
  setProp('results-board','hidden',!entries.length);
  if(!entries.length)return;
  const id=data.self?.playerId||data.self?.userId,mine=e=>Boolean(id&&(e.playerId===id||e.userId===id));
  let rows=standingsWindow(entries,id,4);
  if(data.self&&!rows.some(mine))rows=[...rows.slice(0,3),data.self];
  setText('results-board-title',daily?'Today’s Daily':'All time · Top score');
  $('results-standings').replaceChildren(...rows.map(entry=>standingRow(entry,id,kind)));
}
function revealResults(){
  revealPending=false;
  presentResults();
  countUpFinal(finalTarget);
  const newBest=Math.floor(run.score)>savedBest&&run.score>0;
  $('best-badge').hidden=!newBest;$('results').classList.toggle('new-best',newBest);
  if(newBest){sound.play('best');if(!reduced)retrigger('best-badge','show');}
}
async function submitResult(submission){
  $('resubmit').hidden=true;
  try{
    const result=await api(`/runs/${encodeURIComponent(submission.ticket.runId)}/finish`,{inputs:submission.inputs,version:submission.ticket.version});
    // A completed request must never overwrite the next run's results.
    if(submission.generation!==runGeneration)return;
    pilotStats=result.stats||pilotStats;localDeathPending=false;syncHUD();
    renderBoard(result.leaderboard);pendingSubmission=null;
    // The verified rank replaces the provisional headline.
    const placed=verifiedPlacement(result);
    if(placed!==placement){placement=placed;if(!revealPending)showPlacement();}
    // The server's verdict is authoritative for the personal-best badge.
    if(typeof result.personalBest==='boolean'){
      $('best-badge').hidden=!result.personalBest;$('results').classList.toggle('new-best',result.personalBest);
      if(!result.personalBest)$('record').textContent='Press R to fly again.';
    }
    if(result.rankChange>0&&!reduced)for(const list of ['standings','results-standings']){const you=$(list).querySelector('li.is-you');if(you){you.style.setProperty('--climb',String(Math.min(result.rankChange,6)));you.classList.add('climbed');}}
    const movement=result.previousRank==null?'First placement':result.rankChange>0?`Up ${result.rankChange} place${result.rankChange===1?'':'s'}`:result.rankChange<0?`Down ${-result.rankChange} place${result.rankChange===-1?'':'s'}`:'Rank unchanged';
    finalTarget=result.score;if(!revealPending&&finalAnim%2===0)$('final-score').textContent=format(result.score);
    const chain=Number.isInteger(result.maxCombo)?result.maxCombo:runMaxCombo;
    renderTiles(resultTiles({survival:result.survival,nearMisses:result.nearMisses,chain,shards:result.shards}));
    const notes=[result.personalBest?'New server personal best!':'',result.comboRecord?`New server combo record: ${chain}×!`:result.comboPersonalBest&&chain>0?`Your longest chain yet: ${chain}×.`:''];
    if(result.daily){
      renderBoard(result.daily.leaderboard);
      notes.unshift(result.daily.closed?`The ${result.daily.challengeDate} Daily closed and paid out before this flight landed.`:`Daily #${result.daily.rank} of ${result.daily.leaderboard?.pilots??'—'}${result.daily.personalBest?' · new daily best':''}.`);
      void showWeeklyStanding(submission.generation);
    }else notes.push('Ranked flight: it does not count toward today’s Daily Challenge.');
    $('rank-result').textContent=`Replay verified · server #${result.rank} · ${movement}. ${notes.filter(Boolean).join(' ')}`;
    if(result.comboRecord&&!reduced){sound.play('milestone',{combo:chain});haptic([30,30,60],!reduced);}
  }catch(error){
    if(submission.generation!==runGeneration)return;
    if(placement!=null){placement=null;if(!revealPending)showPlacement();}
    $('rank-result').textContent=`Score not confirmed. ${error.message||'Retry the check or fly again.'}`;
    $('resubmit').hidden=false;
  }
}
// After a Daily: the pilot's weekly league standing (best effort; the board may be unavailable).
async function showWeeklyStanding(generation){
  try{const data=await fetchWeekly();if(generation!==runGeneration)return;setText('weekly-result',weeklyStanding(data));setProp('weekly-result','hidden',false);}
  catch{/* the Daily result stands on its own */}
}
$('resubmit').addEventListener('click',()=>{if(pendingSubmission)void submitResult(pendingSubmission);});
$('launch').addEventListener('click',()=>void start('standard'));
$('fly-again').addEventListener('click',()=>void start('standard'));
$('retry').addEventListener('click',()=>void start('standard'));
$('resume').addEventListener('click',resume);
$('daily-launch').addEventListener('click',()=>void start('daily'));
$('crash-replay').addEventListener('click',beginKillcam);
$('killcam-skip').addEventListener('click',()=>endKillcam(true));
// Leave a pause, the results or a spectator view for the lobby's Play tab.
function backToLobby(){
  if(mode==='preparing')return;
  if(watching)stopWatching();
  endKillcam(false);
  revealPending=false;death=null;leaveReady();courseHud.reset();flightHud.reset();
  live?.setRun(null);$('pause').hidden=false;$('viewer-count').hidden=true;
  ++runGeneration;clearInput();if(mode==='paused')abandonTicket();mode='intro';ticket=null;replay=[];pendingSubmission=null;
  setScreen('lobby');$('overlay').classList.remove('placed','champion');lobbyTabs.select('play');
  $('launch').textContent=launchLabel();$('hud').hidden=true;$('flight-controls').hidden=true;
  setBoardsAvailable(!casualAvailable);
  $('toast').textContent='';$('launch').focus({preventScroll:true});void refreshBoard();void refreshDailyTop();
  setProp('mode-badge','hidden',true);controlsKey='';canvas.setAttribute('aria-label',controlCopy(null).canvasLabel);
  renderPilots();syncPlay();
}
$('back-title').addEventListener('click',backToLobby);
$('results-lobby').addEventListener('click',backToLobby);
$('pause').addEventListener('click',pause);
// ---- Settings: audio, graphics, social ----------------------------------------------------------
// Volumes, mute and reduced effects are remembered per device (storage may be missing in webviews).
const LEVEL_INPUTS={master:'volume',music:'music-volume',effects:'sfx-volume'};
function applyLevel(name,value,save=false){
  const id=LEVEL_INPUTS[name];value=save?saveLevel(seasonalStorage,name,value):clampLevel(value);
  setProp(id,'value',String(value));setText(`${id}-value`,`${value}%`);setAttr(id,'aria-valuetext',`${value}%`);
  $(id).style.setProperty('--fill',`${value}%`);
  if(name==='master')sound.setVolume(value/100);else if(name==='music')sound.setMusicLevel(value/100);else sound.setEffectsLevel(value/100);
}
for(const [name,id] of Object.entries(LEVEL_INPUTS)){
  applyLevel(name,readLevel(seasonalStorage,name));
  $(id).addEventListener('input',()=>applyLevel(name,Number($(id).value),true));
  $(id).addEventListener('change',()=>{if(!muted){sound.unlock();sound.play('click');}});
}
// Recorded music: one track at a time, picked by the Music track setting. Decoded, a track holds
// about 60 MB, so devices that report 2 GB of memory or less keep the synthesised music instead.
const TRACK_KEY='eh-track',musicAllowed=!(navigator.deviceMemory<=2);
let trackChoice=readChoice(TRACK_KEY,TRACK_CHOICES,SHUFFLE),trackId=null,musicLoaded=false,musicMode='intro';
function chooseTrack(){if(!musicAllowed||!musicLoaded)return;const track=pickTrack(trackChoice,trackId);trackId=track.id;void sound.selectTrack(track);}
{
  const select=$('music-track');
  select.replaceChildren(...[[SHUFFLE,'Shuffle'],...TRACKS.map(t=>[t.id,t.title])].map(([value,label])=>new Option(label,value)));
  select.value=trackChoice;select.disabled=!musicAllowed;
  // A named track takes over on the next menu screen; Shuffle keeps the current one until a flight ends.
  select.addEventListener('change',()=>{trackChoice=TRACK_CHOICES.includes(select.value)?select.value:SHUFFLE;saveChoice(TRACK_KEY,trackChoice);if(trackChoice!==SHUFFLE)chooseTrack();});
}
function applyMuted(value,save=false){muted=!!value;sound.setMuted(muted);setAttr('sound','aria-checked',String(muted));if(save)saveFlag(seasonalStorage,'muted',muted);}
applyMuted(readFlag(seasonalStorage,'muted')??false);
$('sound').addEventListener('click',()=>{applyMuted(!muted,true);if(!muted){sound.unlock();sound.play('click');}});
function updateEffects(){ setAttr('effects','aria-checked',String(reduced)); $('game').classList.toggle('reduced-fx',reduced); resize(); configureGraphics(); }
$('effects').addEventListener('click',()=>{reduced=saveFlag(seasonalStorage,'reduced',!reduced);updateEffects();});
updateEffects();
function dash(){if(mode==='playing'&&(run.energy>=100||resonanceReady(run)))dashQueued=true;}
$('dash').addEventListener('pointerdown',e=>{e.preventDefault();dash();});
$('dash').addEventListener('click',e=>{if(e.detail===0)dash();});
const game=$('game');
const isFlightControlTarget=target=>target===canvas||target.closest('#boost');
const blocksFlightHold=target=>target.closest('#overlay, #settings, #dash, #pause, #viewer-count, #emoji-picker, a, input, select, textarea, [contenteditable="true"]');
game.addEventListener('pointerdown',e=>{
  if(!['ready','playing'].includes(mode)||(e.pointerType==='mouse'&&e.button!==0)||blocksFlightHold(e.target))return;
  // The root lets touch players hold any unoccupied flight area, while real controls
  // retain their own behavior. A disabled dash never leaks a boost press underneath.
  if(!isFlightControlTarget(e.target)&&e.target.closest('button'))return;
  e.preventDefault(); game.setPointerCapture(e.pointerId); pressBoost(e); pointers.add(e.pointerId); beginCountdown();
});
for(const event of ['pointerup','pointercancel','lostpointercapture']) game.addEventListener(event,e=>{if(pointers.delete(e.pointerId))releaseBoost(e);});
canvas.addEventListener('contextmenu',e=>e.preventDefault());
window.addEventListener('keydown',e=>{
  // Over an open Settings dialog Escape closes only the dialog; nothing else reaches the game.
  if(settings.isOpen){if(e.code==='Escape'){e.preventDefault();if(!e.repeat)settings.close();}return;}
  if(e.target?.closest?.('input, textarea, select'))return;
  if(e.code==='Escape'||e.code==='KeyP') {e.preventDefault();if(!e.repeat){if(mode==='playing'||mode==='ready')pause();else if(mode==='paused')resume();}return;}
  if(killcam&&['Escape','Space','Enter'].includes(e.code)){e.preventDefault();if(!e.repeat)endKillcam(true);return;}
  // R flies again: always an ordinary flight, never the Daily.
  if(e.code==='KeyR'&&(mode==='dead'||killcam)&&!e.repeat){e.preventDefault();start('standard');return;}
  if(e.code==='KeyC'&&mode==='dead'&&!revealPending&&!e.repeat&&!$('crash-replay').hidden){e.preventDefault();beginKillcam();return;}
  if(mode!=='playing'&&mode!=='ready')return;
  if(boostKeys.has(e.code)){e.preventDefault();pressBoost(e);keys.add(e.code);beginCountdown();}
  if(e.code==='ShiftLeft'||e.code==='ShiftRight'){e.preventDefault();if(!e.repeat)dash();}
});
window.addEventListener('keyup',e=>{if(keys.delete(e.code))releaseBoost(e);});
window.addEventListener('blur',pause);
document.addEventListener('visibilitychange',()=>{if(document.hidden){pause();clearInput();sound.suspend();}else{sound.resume();last=performance.now();resize();}});
// Music may only start after a gesture: the first click or key anywhere (the lobby included) unlocks it.
for(const type of ['pointerdown','keydown'])window.addEventListener(type,()=>{if(!muted)sound.unlock();},{capture:true,passive:true});
window.addEventListener('pagehide',event=>{if(event.persisted){pause();clearInput();}else abandonTicket();});
window.addEventListener('pageshow',event=>{if(event.persisted){last=performance.now();resize();}});
$('connection-retry').addEventListener('click',()=>{if(!profileBusy)void connectDiscord();});
$('profile-share').addEventListener('click',async()=>{
  if(profileBusy||connecting||mode!=='intro'||presence||(!rankedConnected&&!casualAvailable))return;
  profileBusy=true;$('launch').disabled=true;$('connection-retry').disabled=true;
  $('profile-status').textContent='Waiting for Discord permission…';
  let reconnectStarted=false;
  try{
    // Only this deliberate click requests permission to change profile activity.
    // Ask before replacing the game session so Cancel leaves it playable.
    const authorization=await discordSdk.commands.authorize({client_id:discordClientId,response_type:'code',state:'',prompt:'none',scope:['identify','rpc.activities.write']});
    reconnectStarted=true;await connectDiscord(authorization);
    $('profile-status').textContent=presence?'Profile sharing enabled for this session.':
      'Profile sharing was not enabled. You can retry from the lobby.';
  }catch{
    $('profile-status').textContent='Profile sharing was not enabled. You can keep playing.';
  }finally{
    profileBusy=false;
    if(!reconnectStarted){$('launch').disabled=false;$('connection-retry').disabled=false;}
  }
});
$('install-bot').href=DISCORD_INVITE_URL;
$('install-bot').addEventListener('click',async event=>{
  if(!discordSdk)return; // Normal browsers follow the real install link directly.
  event.preventDefault();
  try{await discordSdk.commands.openExternalLink({url:DISCORD_INVITE_URL});}
  catch{window.open(DISCORD_INVITE_URL,'_blank','noopener,noreferrer');}
});

function background(t) {
  ctx.drawImage(backdrop,0,0,width,height);
  for(const star of stars) {
    const drift=reduced?0:t*star.layer*1.6;
    const x=(star.x*width-drift%width+width)%width, y=star.y*height;
    ctx.globalAlpha=.35+Math.sin(t*.7+star.phase)*.18+star.layer*.11;
    ctx.fillStyle=star.layer===3?'#bca7ff':'#bfe6ff';ctx.fillRect(x,y,star.size,star.size);
  }
  ctx.globalAlpha=1;
}
// The lobby dummy run is on screen in the lobby, while a flight is prepared and while a
// watcher waits for the first snapshot: those show the lobby look, which takes today's
// Daily sector while the Daily is on offer (and drops it once it is used).
function lobbyView(){return mode==='intro'||mode==='preparing'||(watching&&!watchedCourse);}
function lobbyCourse(){return lobbyView()&&dailyAvailable()?forecast.current:null;}
function blackHole(t,holeText=null) {
  const look=beginCanvasWorld(ctx,geo(),run,mode,lobbyCourse(),lobbyView());
  drawBlackHole(ctx,t,geo(),reduced,holeCache??={},{lane:false},tideStrength(run,reduced),run.time,seasonTheme(season).hole);
  drawCourseLanes(ctx,geo(),look,{arc:holeText?.arc??true});
}
function object(o,theme=season) {
  const g=geo();
  const p=o.type==='crosser'?{x:g.cx+o.x*g.r,y:g.cy+o.y*g.r}:point(o.radius,o.angle);
  const rr=obstacleSize(g.r,o.size);
  if(o.type==='crosser'){
    ctx.save();ctx.globalAlpha=debrisOpacity(o);
    if(o.warning>0){
      const entry={x:clamp(p.x,18,width-18),y:clamp(p.y,110,height-105)};
      const target={x:g.cx,y:g.cy+o.targetY*g.r};
      ctx.strokeStyle='#ffbf8577';ctx.lineWidth=1.5;ctx.setLineDash([5,9]);
      ctx.beginPath();ctx.moveTo(entry.x,entry.y);ctx.lineTo(target.x,target.y);ctx.stroke();ctx.setLineDash([]);
      ctx.fillStyle='#ffbd80';ctx.beginPath();ctx.arc(entry.x,entry.y,7,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#ffe2bd';ctx.font='700 10px system-ui';ctx.textAlign=o.vx>0?'left':'right';
      ctx.fillText('INCOMING',entry.x+(o.vx>0?12:-12),entry.y-12);
      ctx.restore();return;
    }
    const speed=Math.hypot(o.vx,o.vy),length=reduced?rr*3:rr*7;
    const tx=p.x-o.vx/speed*length,ty=p.y-o.vy/speed*length;
    const fire=ctx.createLinearGradient(tx,ty,p.x,p.y);fire.addColorStop(0,'#ff724400');fire.addColorStop(1,'#ffc88dcc');
    ctx.strokeStyle=fire;ctx.lineWidth=rr*1.2;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(tx,ty);ctx.lineTo(p.x,p.y);ctx.stroke();
    ctx.restore();
  }
  ctx.save();ctx.globalAlpha=debrisOpacity(o);ctx.translate(p.x,p.y);
  if(o.type==='shard'||o.type==='resonance'){const halo=ctx.createRadialGradient(0,0,0,0,0,rr*2.4);halo.addColorStop(0,'rgba(111,236,255,.5)');halo.addColorStop(1,'rgba(111,236,255,0)');ctx.fillStyle=halo;ctx.beginPath();ctx.arc(0,0,rr*2.4,0,Math.PI*2);ctx.fill();}
  ctx.rotate(hazardRotation(o,theme));
  drawObjectArt(ctx,o,rr,reduced,theme);
  ctx.restore();
}
function ship(t) {
  const p=point(drawRadius(run,mode)), size=rocketSize(geo().r), rider=pilotRider();
  if(mode==='playing') {
    if(thrustActive(run,watching?!!(watchedInput&1):boosting())&&Math.random()<.7){particles.push({x:p.x-size*.28,y:p.y+size*.12,vx:-80-Math.random()*90,vy:25+Math.random()*30,life:.3,max:.3,color:'#53eaff',size:1.2+Math.random()*2});}
  }
  const victoryAge=victoryTrail(),vic=victoryPose(victoryAge,geo().r,reduced);
  if(victoryAge<0&&((mode==='dead'&&!(killcam&&!killcam.ended))||(watching&&!run.alive)))return;
  ctx.save();ctx.translate(p.x,p.y+vic.dy);
  if(victoryAge>=0){ctx.globalAlpha=.4*vic.glow;ctx.fillStyle='#ffd77a';ctx.beginPath();ctx.arc(0,0,size*.9,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#ffe7a3';ctx.lineWidth=2;for(const k of vic.rings){ctx.globalAlpha=(1-k)*.85;ctx.beginPath();ctx.arc(0,0,size*(.5+easeOutCubic(k)*1.6),0,Math.PI*2);ctx.stroke();}ctx.globalAlpha=1;}
  drawPhaseReady(ctx,size,resonanceReady(run)?100:run.energy,run.phase,t,reduced);
  if(heatLevel(run)>=65&&victoryAge<0){
    ctx.strokeStyle='#ffbc86';ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(-7,-size*.65);ctx.lineTo(0,-size*.78);ctx.lineTo(7,-size*.65);ctx.stroke();
    ctx.font='700 10px system-ui';ctx.textAlign='center';ctx.fillStyle='#ffcca7';ctx.fillText(controlCopy(run).coolTag,0,size*.78+10);
  }
  if(run.phase>0){ctx.strokeStyle='#beacff';ctx.lineWidth=2;ctx.shadowColor='#a18aff';ctx.shadowBlur=reduced?0:22;ctx.beginPath();ctx.arc(0,0,size*.48,0,Math.PI*2);ctx.stroke();ctx.shadowBlur=0;}
  const tremble=rocketTremble(run.multiplier,run.time,reduced);
  ctx.translate(tremble.x,tremble.y);
  ctx.rotate(Math.PI*.23-run.velocity*.6+tremble.angle+vic.tilt);
  if(victoryAge>=0||thrustActive(run,watching?!!(watchedInput&1):boosting())&&mode==='playing'){
    const [nx,ny]=rider.nozzle;
    ctx.fillStyle='#a0faff';ctx.beginPath();ctx.moveTo(size*(nx-.055),size*(ny-.04));ctx.lineTo(size*(nx-.415-Math.sin(t*60)*.05),size*(ny+.28));ctx.lineTo(size*(nx+.055),size*(ny+.04));ctx.closePath();ctx.fill();
  }
  const art=pilotArt().image;
  if(art.complete&&art.naturalWidth)ctx.drawImage(art,-size/2,-size/2,size,size);
  else{ctx.fillStyle='#75efff';ctx.beginPath();ctx.moveTo(size*.4,0);ctx.lineTo(-size*.3,-size*.2);ctx.lineTo(-size*.2,size*.2);ctx.closePath();ctx.fill();}
  drawNoseHeat(ctx,size,visualHeat(run.heat,run.multiplier),run.time,reduced,rider.nose);
  ctx.restore();
  if(mode==='playing'&&run.time<8){ctx.fillStyle='#d6faff';ctx.font='700 10px system-ui';ctx.textAlign='center';ctx.fillText('YOU',p.x,p.y-size*.55);}
}
function renderPixi(rawDt){
  // Death plays in slow motion. Sim time is separate.
  const dt=rawDt*juice.timeScale;
  visualTime+=dt;updateJuice(juice,rawDt,visualTime);
  if(shake>0&&!reduced)shake=Math.max(0,shake-dt*25);
  if(mode==='intro')run.radius=.83+Math.sin(visualTime*.7)*.025;
  const flying=mode==='playing'||!!killcam||(watching&&watchedStatus==='playing');
  const boost=thrustActive(run,killcam?!!(killcam.input&1):watching?!!(watchedInput&1):boosting());
  victoryTrail();const pilot=pilotArt();
  if(flying&&boost&&!reduced&&Math.random()<.45){const p=point(pilotRadius(run)),size=rocketSize(geo().r),[sx,sy]=pilotRider().sparks;particles.push({x:p.x+size*sx,y:p.y+size*sy,vx:-110-Math.random()*90,vy:30+Math.random()*40,life:.3,max:.3,color:seasonTheme(season).exhaust,size:1+Math.random()*1.4,kind:'spark',drag:1});}
  for(const p of particles){p.life-=dt;if(p.drag){const k=Math.exp(-p.drag*dt);p.vx*=k;p.vy*=k;}p.x+=p.vx*dt;p.y+=p.vy*dt;}
  gpu.render({run,mode:killcam?(killcam.ended?'dead':'playing'):mode,watching,boost,flying,t:visualTime,dt,frameMs,phase:specialState(run),particles,comboUntil,comboText,comboTitle,rocket:pilot.image,rider:pilot.art??undefined,hitstop:mode==='playing'&&performance.now()<hitstopUntil,darkImages,juice,death,season,course:lobbyCourse(),lobby:lobbyView()});
  compactParticles(particles,particleCap());
  if(mode!=='playing'&&!killcam)comboUntil=0;
  if(visualTime>toastUntil)setText('toast','');
}
function render(dt) {
  visualTime+=dt;updateJuice(juice,dt,visualTime);ctx.save();ctx.setTransform(ratio,0,0,ratio,0,0);
  if(shake>0&&!reduced){ctx.translate(Math.sin(visualTime*100)*shake,Math.cos(visualTime*87)*shake);shake=Math.max(0,shake-dt*25);}
  const phaseView=specialState(run);
  // In-hole text: one headline at a time, the same rule as the WebGL renderer (phases-fx.mjs).
  const comboOn=(mode==='playing'||!!killcam)&&visualTime<comboUntil;
  const holeText=mode!=='intro'?holeTextFor({g:geo(),run,reduced,phase:phaseBlock(run,phaseView),combo:comboOn?{title:comboTitle,text:comboText}:null}):null;
  background(visualTime);phaseBackdrop(ctx,width,height,phaseView.kinds.length?phaseView.kinds:phaseView.kind,dt,reduced);blackHole(visualTime,holeText);
  if(mode!=='intro'){for(const o of run.objects)object(o);for(const o of run.crossers)object(o);}
  if(mode!=='intro')drawCourseCanvas(ctx,geo(),run,mode,visualTime,reduced);
  if(mode!=='intro')drawDarkn1de(ctx,geo(),run,darkImages,reduced,null,holeText);
  if(mode!=='intro')drawSpecial(ctx,geo(),run,phaseView,reduced,true,season,holeText);
  if(mode==='intro'){run.radius=.83+Math.sin(visualTime*.7)*.025;}
  // Particles sit behind the ship so a burst at the pilot never hides it.
  for(const p of particles){p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;ctx.globalAlpha=Math.max(0,p.life/p.max);ctx.fillStyle=p.color;ctx.fillRect(p.x,p.y,p.size,p.size);}
  compactParticles(particles,particleCap());ctx.globalAlpha=1;
  ship(visualTime);
  if(mode==='playing'&&heatLevel(run)>65){ctx.strokeStyle=`rgba(255,117,86,${(heatLevel(run)-65)/90})`;ctx.lineWidth=6;ctx.strokeRect(3,3,width-6,height-6);}
  ctx.restore();
  if (comboOn && holeText) {
    const {cx, cy, r} = geo(), head = holeText.headline?.kind === 'combo' ? holeText.headline.lines : [], small = holeText.compact?.kind === 'combo' ? holeText.compact : null;
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const line of head) { ctx.fillStyle = line.role === 'title' ? '#9af3ff' : '#f3f7fa'; ctx.font = `700 ${line.size}px system-ui`; ctx.fillText(line.text, cx, cy + line.y, r * .6); }
    if (small) { ctx.fillStyle = '#9af3ff'; ctx.font = `700 ${small.size}px system-ui`; ctx.fillText(small.text, cx, cy + small.y, r * .62); }
    ctx.restore();
  } else if (mode !== 'playing' && !killcam) { comboUntil = 0; }
  if(visualTime>toastUntil)setText('toast','');
}
function frame(now) {
  if(disposed)return;
  // Schedule first so a transient render error cannot permanently stop drawing.
  animationFrame=requestAnimationFrame(frame);
  if(document.hidden||canvas.clientWidth<1||canvas.clientHeight<1){pause();clearInput();last=now;lastRaf=0;if(quality)restartQuality(quality,now);return;}
  // Display refresh is measured from every callback; the FPS target may skip some.
  if(lastRaf)sampleRefresh(refreshMeter,now-lastRaf);
  lastRaf=now;
  // The quality controller may fall back from the target pace to the steady 60 fps pace
  // (quality.mjs: sharpness comes before a frame rate above 60).
  const targetDivisor=frameDivisor(refreshMeter.hz,fpsTarget),steadyDivisor=frameDivisor(refreshMeter.hz,'60');
  const divisor=quality&&steadyPace(quality)?steadyDivisor:targetDivisor;
  // The budget follows the measured refresh as well as the divisor: on a 120 or 144 Hz display
  // with the 120 or Max target the divisor stays 1 while the budget drops from 16.7 ms to 8.3 or
  // 6.9 ms. setBudget ignores a call that changes nothing, so this runs every callback.
  frameDivisorNow=divisor;if(quality&&setBudget(quality,frameBudget(refreshMeter.hz,targetDivisor),now,frameBudget(refreshMeter.hz,steadyDivisor)))applyQuality();
  if(!frameDue(now,lastRender,refreshMeter.hz,divisor))return;
  const interval=lastRender?now-lastRender:0;lastRender=now;
  if(quality&&interval&&sampleFrame(quality,interval,now))applyQuality();
  if(gpu&&interval&&mode==='playing')recordFrame(perf,interval,{tier:pipeline.tier,scale:pipeline.scale,refresh:refreshMeter.hz});
  setProp('profile-setting','hidden',mode!=='intro'||(!rankedConnected&&!casualAvailable));
  setProp('profile-share','disabled',profileBusy||connecting||!!presence);
  setText('profile-share',profileBusy?'Connecting profile…':presence?'Profile sharing enabled':'Show on Discord profile');
  const elapsed=Math.max(0,(now-last)/1000);last=now;frameMs=elapsed*1000;
  // dt is clamped below, so a slow frame or a stall never advances the flight by more
  // than .1 s: a long frame only slows the flight down, it cannot kill the player. One
  // long frame (a busy system, a weak GPU) therefore just continues. A gap longer than
  // STALL_PAUSE_S (system sleep, a debugger, a frozen webview) pauses the flight, so the
  // pilot comes back to a paused flight. Tab switches pause through visibilitychange.
  // The first frames of a run are exempt (a software renderer may still be compiling).
  if(elapsed>STALL_PAUSE_S&&mode==='playing'&&!launchGraceFrames)pause();
  if(launchGraceFrames)launchGraceFrames--;
  const dt=Math.min(elapsed,.1);
  const presenceState=casualAvailable&&['playing','ready','dead'].includes(mode)?`casual-${mode}`:mode;
  if(presence&&presenceMode!==presenceState){presenceMode=presenceState;presence.update(presenceState,flightStartedAt);}
  if(watching){
    const view=playback.sample(now);
    if(view){run=view.state;watchedInput=view.input;syncHUD();setText('watch-charge',resonanceReady(run)?'Resonance Pulse ready':`${abilityName(run.course?.ship)} ${Math.floor(run.energy)}%`);}
    if(watchAlive&&!run.alive&&!completed(run)){const p=point(pilotRadius(run));burst(p.x,p.y,seasonTheme(season).fx.death,40,{speed:220,ring:150,smoke:5,bits:8});shockwave(juice,p.x,p.y,1,visualTime);addTrauma(juice,.5);}
    else if(watchAlive&&!run.alive){const p=point(pilotRadius(run));burst(p.x,p.y,COLORS.finish,60,{speed:200,sparks:.8,ring:260});shockwave(juice,p.x,p.y,1.3,visualTime);}
    watchAlive=run.alive;
    if(now-lastWatchFrame>3000&&['playing','ready','paused'].includes(watchedStatus)){$('watch-status').textContent='Live view delayed · reconnecting…';watchedStatus='reconnecting';}
  }
  if(revealPending&&mode==='dead'&&now>=revealAt)revealResults();
  if(!hudWarmed&&mode==='intro'&&now>=hudWarmAt)startHudWarm();
  if(killcam)advanceKillcam(dt);
  // Darkn1de's sound follows the run itself, so spectators hear what the pilot hears.
  if(mode!=='intro'){const played=new Set();for(const [cue,index] of darkCues(run)){if(played.has(cue))continue;played.add(cue);sound.play(DARK_SOUNDS[cue],{index});if(DARK_HAPTICS[cue]&&!watching)haptic(DARK_HAPTICS[cue],!reduced);}}
  if(mode==='playing') {
    // A hitstop holds the sim clock: no ticks, and the blend (so the picture) holds still.
    if(now>=hitstopUntil)accumulator+=dt;
    while(accumulator>=DT&&mode==='playing') {
      const input={boost:boosting()||boostOwed>0,dash:dashQueued};
      if(boostOwed>0)boostOwed--;if(input.boost)boostPressSeen=true;
      if(import.meta.env.DEV&&devHooks.pilot)Object.assign(input,devHooks.pilot(run));
      replay.push((input.boost?1:0)|(input.dash?2:0));
      interp.capture(run);step(run,input);dashQueued=false;accumulator-=DT;
      if(import.meta.env.DEV&&devHooks.tick)devHooks.tick(run);
      if(run.combo>runMaxCombo){for(const mark of COMBO_MILESTONES)if(runMaxCombo<mark&&run.combo>=mark){message(`${mark}× CHAIN · +${Math.round(comboBonus(run.combo)*100)}% SCORE`,1.8,'gold');sound.play('milestone',{combo:mark});haptic([20,20,40],!reduced);}runMaxCombo=run.combo;}
      for(const e of run.events){
        if(e.type==='phase-start'){
          const names=run.specials.map(p=>phaseNames[p.kind]);$('phase-status').textContent=names.join(' + ');
          showBanner(run.specials.length>1?'PHASES STACKING':'NEW PHASE',names.join(' + '),phaseCueLine(specialState(run),run),run.specials.at(-1)?.kind??'orbit');
          sound.play('phase');addTrauma(juice,.15);
        }
        if(e.type==='storm-start'){showBanner('60 SECONDS',seasonalCopy('ASTEROID STORM',season),'Incoming crossings · watch the warning lines','asteroids');sound.play('storm');addTrauma(juice,.2);}
        if(e.type==='incoming'&&!run.events.some(event=>event.type==='storm-start')){message(seasonalCopy('Incoming asteroid — watch the crossing path',season),1.4);sound.play('incoming');}
        // Darkn1de flips the controls; on an inverted-controls day that flips them back to normal.
        if(e.type==='dark-arrival'){$('phase-status').textContent=`Darkn1de${e.round?` · round ${e.round+1}`:''} · ${isInverted(run)?'controls inverted':'controls back to normal'}`;}
        if(e.type==='breach-start'){$('phase-status').textContent='Breachstorm · collect 10 Resonance Shards';message(`${isInverted(run)?'Controls inverted again':'Controls restored'} · collect 10 Resonance Shards`,3);}
        if(e.type==='resonance'){const p=point(e.radius,e.angle);burst(p.x,p.y,'#8afff5',20,{speed:150,ring:70});sound.play('shard',{index:run.resonance});sound.play('darkHit');haptic(18,!reduced);if(resonanceReady(run))message('RESONANCE PULSE READY · USE YOUR ABILITY',3,'violet');}
        if(e.type==='resonance-pulse'){
          $('phase-status').textContent='Darkn1de disrupted';message('RESONANCE PULSE · BREACH SEALED',2.5,'violet');sound.play('dash');
          const p=point(pilotRadius(run));burst(p.x,p.y,'#8afff5',55,{speed:270,ring:280});shockwave(juice,p.x,p.y,1.4,visualTime);
          punch(juice,{flash:.25,color:[.4,1,.95],chroma:.6,speedLines:1,zoom:.035});addTrauma(juice,.25);
        }
        if(e.type==='dash'&&!run.events.some(event=>event.type==='resonance-pulse')){
          message(`${abilityName(run.course?.ship).toUpperCase()} · PASS THROUGH`,.8,'violet');sound.play('dash');const p=point(pilotRadius(run));
          burst(p.x,p.y,'#b9a6ff',30,{speed:220,ring:140});shockwave(juice,p.x,p.y,.8,visualTime);
          punch(juice,{flash:.3,color:[.66,.55,1],chroma:.9,speedLines:1,zoom:.03});addTrauma(juice,.2);haptic(25,!reduced);
        }
        if(e.type==='shard'){const p=point(e.radius,e.angle);burst(p.x,p.y,'#7df4ff',12,{speed:120,sparks:.8,ring:46});sound.play('shard',{index:run.shards});}
        comboEvent(e,true);
        presentCourseEvent(e,true);
        // A sprint ends with 'finish' (cause 'complete'), not a death.
        if(e.type==='death'||e.type==='finish')finish();
      }
    }
    simAlpha=tickAlpha(accumulator,DT);
    syncHUD();
  }
  if(killcam)simAlpha=killcam.ended?1:tickAlpha(killcam.acc,DT);
  if(live&&ticket&&!killcam&&['ready','playing','paused','dead'].includes(mode)&&now-lastBroadcast>=100){
    lastBroadcast=now;live.snapshot(run,mode,boosting()?1:0);
  }
  // Shuffle: each finished flight brings a different track to the results and the next lobby.
  if(mode!==musicMode){if(mode==='dead'&&trackChoice===SHUFFLE)chooseTrack();musicMode=mode;}
  sound.update({music:watching||['preparing','ready','playing','dead'].includes(mode),scene:musicScene({mode,counting:launchCount.running,flown:run.time>0,watching,watchedStatus}),active:mode==='playing'||(watching&&watchedStatus==='playing'),
    intensity:clamp((run.multiplier-1)/4,0,1),boost:mode==='playing'&&thrustActive(run,boosting())});
  // Draw a blend between the last two ticks. Spectators already get smoothed
  // snapshots from playback.mjs and the lobby animates its own dummy run.
  if(mode==='intro'&&!watching&&!killcam&&lobbyTabs.current==='howto'&&guide&&!settings.isOpen&&(!usePixi||gpu&&!gpu.lost)){
    try{if(guide.frame(now,paintGuide))return;}
    catch(error){
      console.error('Preview unavailable',error);
      $('game-guide').textContent='Could not draw preview. Reopen Game Guide to retry.';
      $('instructions').hidden=false;
      guide=null;
    }
  }
  const sim=run;
  if(!watching&&mode!=='intro')run=interp.view(run,simAlpha);
  if(import.meta.env.DEV)devAlphas.push(simAlpha)>240&&devAlphas.shift();
  try{if(usePixi)renderPixi(dt);else render(dt);}finally{run=sim;}
}
const devAlphas=[];
// DEV: the hitch harness (dev/eh13-hitch.mjs) flies with a per-tick pilot and reads tick events.
const devHooks={pilot:null,tick:null};
// Static HUD tier (software rendering or Low): paint the flight HUD once while the lobby is up,
// so a software GPU builds its raster pipelines before Launch (hud-warm.mjs). Once per page.
let hudWarm=null,hudWarmed=false,hudWarmAt=Infinity;
const HUD_WARM_DELAY_MS=2500;
function startHudWarm(){
  if(hudWarmed||mode!=='intro'||watching||$('game').dataset.hudFx!=='static')return;
  hudWarmed=true;hudWarm=warmHud({game:$('game'),run,onDone:()=>{hudWarm=null;}});
}
function stopHudWarm(){hudWarm?.cancel();hudWarm=null;}
// Freeze the simulation for a moment of impact (for example 45 ms on a close
// call). The picture holds the current blend; nothing is skipped or replayed.
function hitstop(ms=45){if(!reduced)hitstopUntil=Math.max(hitstopUntil,performance.now()+ms);}
// ---- Graphics settings and the adaptive quality controller ----
function applyQuality(){
  if(!quality||!gpu)return;
  // lowAhead: the controller may step down to low, so the renderer prepares it (pixi-renderer.mjs).
  gpu.setQuality({...qualityLevel(quality),lowAhead:quality.ladder.at(-1)?.tier==='low'});
  updatePipeline({refresh:refreshMeter.hz,target:fpsTarget});
  flightHud.setTier(pipeline.tier,pipeline.software);
  syncGraphicsStatus();
}
function configureGraphics(){
  if(!quality)return;
  configureQuality(quality,{mode:qualityMode,maxTier:forcedLowTier?'low':reduced?'medium':'ultra'},performance.now());
  setBudget(quality,frameBudget(refreshMeter.hz,frameDivisor(refreshMeter.hz,fpsTarget)),performance.now(),frameBudget(refreshMeter.hz,frameDivisor(refreshMeter.hz,'60')));
  applyQuality();
}
function syncGraphicsStatus(){
  const tier=pipeline.tier[0].toUpperCase()+pipeline.tier.slice(1);
  setText('quality-status',`${qualityMode==='auto'?'Auto · ':''}${tier} · ${Math.round(pipeline.scale*100)}% resolution${pipeline.hdr?' · HDR':''}${quality&&steadyPace(quality)?' · steady 60 fps':''}`);
}
let lastPerfBody=null;
function sendFlightPerf(){
  if(!gpu)return;
  const body=perfBody(perf,{flightSeconds:run.time,gpu:gpu.caps.gpu,target:fpsTarget,auto:qualityMode==='auto',mobile:mobileControls.matches});
  resetPerfSampler(perf);lastPerfBody=body;
  void sendPerfSample(api,body);
}
// Quality and frame-rate target: segmented controls (one pressed button each).
function syncSegments(){
  for(const [id,value] of [['quality',qualityMode],['fps-target',fpsTarget]])for(const button of $(id).querySelectorAll('[data-value]'))button.setAttribute('aria-pressed',String(button.dataset.value===value));
}
syncSegments();
$('quality').addEventListener('click',e=>{const value=e.target.closest('[data-value]')?.dataset.value;if(!value)return;qualityMode=QUALITY_MODES.includes(value)?value:'auto';saveChoice(QUALITY_KEY,qualityMode);syncSegments();configureGraphics();});
$('fps-target').addEventListener('click',e=>{const value=e.target.closest('[data-value]')?.dataset.value;if(!value)return;fpsTarget=FPS_TARGETS.includes(value)?value:'120';saveChoice(FPS_KEY,fpsTarget);syncSegments();configureGraphics();});
rocket.addEventListener('error',()=>{$('load-error').hidden=false;$('load-error').textContent='Character artwork could not load. The flight prototype still works with a simple marker.';});
window.addEventListener('error',()=>{if(mode==='playing')pause();$('load-error').hidden=false;$('load-error').textContent='The activity encountered an error. Reload the page to try again.';});
if(import.meta.env.PROD)patchUrlMappings([{prefix:'/api',target:'api.acosmibot.com/api'},{prefix:'/discord-cdn',target:'cdn.discordapp.com'}]);
// Fonts are inlined as data URLs: no remote font fetch and no extra Activity asset path.
async function loadFonts(){
  try{
    const faces=[[chakra600,'600'],[chakra700,'700']].map(([source,weight])=>new FontFace('Chakra Petch',`url(${source}) format("woff2")`,{weight,style:'normal',display:'swap'}));
    for(const face of faces)document.fonts.add(face);
    await Promise.race([Promise.all(faces.map(face=>face.load())),new Promise(resolve=>setTimeout(resolve,1500))]);
  }catch{ /* system fonts remain a complete fallback */ }
}
async function bootRenderer(){
  let stage='loading';
  try{
    await loadFonts();
    // The first AudioContext can block for ~200 ms: build it now, before the lobby animates (it
    // starts suspended; the Launch press resumes it).
    sound.prepare();
    if(usePixi){
      const {createFlightRenderer}=await import('./pixi-renderer.mjs');
      stage='initializing';
      gpu=await createFlightRenderer(canvas,{onLost(){pause();clearInput();message('Graphics interrupted. Waiting to reconnect…',3600);},onRestored(){message('Graphics restored. Resume your flight when ready.',5);},
        onBlackFrames(){forcedLowTier=true;configureGraphics();}});
      // Software rasterizers start on the lightest settings and climb only if frames allow.
      quality=createQualityController({mode:qualityMode,maxTier:reduced?'medium':'ultra',start:gpu.caps.software?'lightest':'default',now:performance.now()});
      updatePipeline({software:gpu.caps.software});
    }
    if(disposed){gpu?.destroy();return;}
    stage='scene';
    resize();applyQuality();syncGraphicsStatus();animationFrame=requestAnimationFrame(frame);void connectDiscord();
    // The music downloads once the lobby is up (see chooseTrack).
    setTimeout(()=>{musicLoaded=true;chooseTrack();},1200);
    if(usePixi)hudWarmAt=performance.now()+HUD_WARM_DELAY_MS;
    if(usePixi)setTimeout(()=>$('overlay').classList.add('live'),900);
  }catch(error){
    const messages={loading:'Game files could not load. Close and reopen the Activity. (EH-LOAD)',initializing:'The game renderer could not initialize. Close and reopen the Activity. (EH-RENDER)',scene:'The game scene could not start. Close and reopen the Activity. (EH-SCENE)'};
    $('load-error').hidden=false;$('load-error').textContent=messages[stage];
    $('launch').disabled=true;console.error('Event Horizon renderer initialization failed',error);
  }
}
// Local visual QA only; stripped from production builds.
if(import.meta.env.DEV)window.__eventHorizonDev={connectLive(options){live?.stop();live=new LiveClient({...options,onMessage:liveMessage,onStatus:setLiveStatus});$('live-lobby').hidden=false;live.start();},fly(){casualAvailable=true;setConnectionState('casual');void start();},casual(){casualAvailable=true;void shipPicker.setSession({canBuy:false});setConnectionState('casual');},seasons(value={halloween:'playable',thanksgiving:'playable',christmas:'coming_soon'}){applySeasonAvailability(value);return seasonAvailability;},lobby(used=false){rankedConnected=true;casualAvailable=false;dailyAttemptedDay=used?utcDay():null;setConnectionState('ready');},banner(){showBanner('NEW PHASE','GRAVITY TIDE','The hole surges · hold altitude','tide');},state:()=>({mode,score:run.score,heat:run.heat,frameMs,stats:gpu?.stats(),pipeline:{tier:pipeline.tier,scale:pipeline.scale,resolution:pipeline.resolution,hdr:pipeline.hdr,refresh:refreshMeter.hz,divisor:frameDivisorNow,budget:quality?.budgetMs,changes:quality?.changes,software:pipeline.software,gpu:gpu?.caps.gpu}}),run:()=>run,
  alphas:()=>devAlphas.slice(),music:()=>sound.musicState,hooks:devHooks,mode:()=>mode,pipeline,hitstop,lockQuality(tier,scale=1){quality=null;gpu?.setQuality({tier,scale});},
  // Menus: open a lobby tab or a Settings tab, and read where the menus are.
  menu:{tab:name=>lobbyTabs.select(name),settings(tab){settings.open($('open-settings'));if(tab)settingsTabs.select(tab);},close:()=>settings.close(),board:kind=>selectBoard(kind),pilots(flights){liveFlights=flights;liveStatus='connected';$('live-lobby').hidden=false;renderPilots();},
    state:()=>({screen:$('overlay').hidden?null:$('overlay').dataset.screen,tab:lobbyTabs.current,settings:settings.isOpen?settingsTabs.current:null,focus:document.activeElement?.id||document.activeElement?.tagName})},gpu:()=>gpu,lastPerf:()=>lastPerfBody,perf:(seconds=run.time)=>perfBody(perf,{flightSeconds:seconds,gpu:gpu?.caps.gpu,target:fpsTarget,auto:qualityMode==='auto',mobile:mobileControls.matches})};
window.addEventListener('pagehide',event=>{if(event.persisted)return;disposed=true;cancelAnimationFrame(animationFrame);resizeObserver.disconnect();gpu?.destroy();});
// DEV labs: forced courses (?eh=), warp (?warp=), a mock ranked server and course hooks.
// dev-tools.mjs is only imported here, so production builds never contain it.
if(import.meta.env.DEV)void import('./dev-tools.mjs').then(labs=>{
  const search=location.search,warpTo=labs.parseWarp(search);
  devLab={
    casualTicket:ship=>labs.casualTicket(search,ship),
    afterStart(){if(warpTo!=null)devWarp(warpTo);},
  };
  function devWarp(target){
    if(mode!=='ready'||!ticket)return null;
    const result=labs.warp(run,target,{maxTicks:ticket.maxTicks});
    run=result.state;replay=result.inputs;for(const e of result.events)logEvent(flightLog,e);
    interp.reset();singles.reset();courseHud.reset();flightHud.reset();hideLaunchCard();syncHUD();
    message(`Warped to ${run.time.toFixed(1)}s · hold to fly`,4);
    return {time:run.time,rewinds:result.rewinds,alive:run.alive};
  }
  Object.assign(window.__eventHorizonDev,{
    labs,
    // Fake a ranked lobby: mock server, Daily course ('auto' or null), weekly league.
    // configVersion/configHash: what the mock /config reports (a mismatch blocks ranked play).
    // Ships: balance (bank Acosmicoins), owned (ids), shipFail ('load' | 'buy' | 'timeout'), shipDelay (ms).
    ranked({daily='open',course='auto',weekday,seed,dayIndex,configVersion,configHash,balance,owned,shipFail,shipDelay}={}){
      const server=labs.createMockServer({weekday,dailySeed:seed,course,dailyUsed:daily==='used',dayIndex,configVersion,configHash,balance,owned,shipFail,shipDelay});
      labs.installMockFetch(server);setSession('dev-mock-session');void shipPicker.setSession({canBuy:true});
      rankedConnected=true;casualAvailable=false;dailyAttemptedDay=daily==='used'?utcDay():null;forecast.set(server.dailyCourse);
      // The same order as connectDiscord: the engine check runs before any board or ticket request.
      if(!applyEngineCheck(server.config)){setConnectionState('ready');void refreshBoard();void refreshDailyTop();}
      return server;
    },
    ships:()=>shipPicker,
    dailyCard(course,day){forecast.set(course,day);syncPlay();return forecast.current;},
    // Run the 30 s lobby timer's Daily check now (with Date.now shifted to cross 00:00 UTC).
    dailyTick(){const changed=forecast.tick();syncPlay();return changed;},
    weekly(){lobbyTabs.select('boards');selectBoard('weekly');},
    courseCard(){showLaunchCard();},
    emit(event){presentCourseEvent(event,true);},
    warp:devWarp,
  });
});
void bootRenderer();
