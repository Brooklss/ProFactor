// Exercise drawings: one line-art style for the whole library, stored with the app in /ex/.
// Drawings by Workout Guide (Bryl Lim, after Everkinetic) and Open Exercise Art (Alex Mollard), CC BY-SA 4.0: see /ex/CREDITS.md
// name|file|frames   (frames: start and end position; left out when there is one drawing)
const LIST = `
Bench Press (Barbell)|bench-press|2
Incline Bench Press (Barbell)|incline-bench-press|2
Decline Bench Press (Barbell)|decline-bench-press|2
Bench Press (Dumbbell)|dumbbell-bench-press|2
Incline Bench Press (Dumbbell)|incline-dumbbell-press|2
Bench Press (Smith Machine)|smith-machine-bench-press
Chest Press (Machine)|machine-chest-press|2
Chest Fly (Dumbbell)|dumbbell-fly|2
Cable Fly|cable-fly|2
Pec Deck (Machine)|pec-deck|2
Push Up|push-up|2
Chest Dip|chest-dip
Deadlift (Barbell)|deadlift|2
Romanian Deadlift (Barbell)|romanian-deadlift|2
Romanian Deadlift (Dumbbell)|dumbbell-romanian-deadlift|2
Bent Over Row (Barbell)|barbell-row|2
Pendlay Row (Barbell)|pendlay-row|2
Dumbbell Row|one-arm-dumbbell-row|2
Seated Cable Row|seated-row|2
T-Bar Row|t-bar-row|2
Chest Supported Row (Machine)|chest-supported-row|2
Lat Pulldown (Cable)|lat-pulldown|2
Close Grip Lat Pulldown|close-grip-lat-pulldown|2
Pull Up|pull-up|2
Chin Up|chin-up|2
Assisted Pull Up (Machine)|assisted-pull-up|2
Straight Arm Pulldown|straight-arm-pulldown|2
Back Extension|back-extension|2
Shrug (Barbell)|shrug|2
Shrug (Dumbbell)|dumbbell-shrug|2
Overhead Press (Barbell)|overhead-press|2
Seated Shoulder Press (Dumbbell)|seated-dumbbell-press|2
Shoulder Press (Machine)|machine-shoulder-press|2
Arnold Press (Dumbbell)|arnold-press|2
Lateral Raise (Dumbbell)|lateral-raise|2
Lateral Raise (Cable)|cable-lateral-raise
Lateral Raise (Machine)|machine-lateral-raise|2
Front Raise (Dumbbell)|front-raise|2
Rear Delt Fly (Dumbbell)|bent-over-rear-delt-raise|2
Reverse Fly (Machine)|reverse-pec-deck
Face Pull (Cable)|face-pull|2
Upright Row (Barbell)|upright-row|2
Bicep Curl (Barbell)|barbell-curl
Bicep Curl (Dumbbell)|bicep-curl|2
EZ Bar Curl|ez-bar-curl|2
Hammer Curl (Dumbbell)|hammer-curl|2
Preacher Curl (Machine)|machine-bicep-curl
Preacher Curl (EZ Bar)|preacher-curl
Incline Curl (Dumbbell)|incline-dumbbell-curl|2
Bicep Curl (Cable)|cable-curl|2
Concentration Curl|concentration-curl|2
Triceps Pushdown (Cable)|tricep-pushdown|2
Triceps Rope Pushdown|rope-tricep-pushdown|2
Overhead Triceps Extension (Cable)|overhead-tricep-extension|2
Overhead Triceps Extension (Dumbbell)|dumbbell-overhead-tricep-extension|2
Skullcrusher (EZ Bar)|skull-crusher|2
Close Grip Bench Press|close-grip-bench-press|2
Triceps Dip|dip
Triceps Kickback (Dumbbell)|tricep-kickback|2
Squat (Barbell)|squat|2
Front Squat (Barbell)|front-squat|2
Goblet Squat|goblet-squat|2
Hack Squat (Machine)|hack-squat
Leg Press (Machine)|leg-press|2
Bulgarian Split Squat|bulgarian-split-squat|2
Lunge (Dumbbell)|dumbbell-lunge
Walking Lunge|walking-lunge|2
Leg Extension (Machine)|leg-extension|2
Smith Machine Squat|smith-machine-squat|2
Lying Leg Curl (Machine)|lying-leg-curl|2
Seated Leg Curl (Machine)|seated-leg-curl|2
Good Morning (Barbell)|good-morning|2
Hip Thrust (Barbell)|hip-thrust|2
Hip Thrust (Machine)|smith-machine-hip-thrust|2
Glute Bridge|glute-bridge|2
Cable Kickback|cable-kickback|2
Hip Abduction (Machine)|hip-abduction-machine|2
Hip Adduction (Machine)|hip-adduction-machine|2
Sumo Deadlift (Barbell)|sumo-deadlift|2
Standing Calf Raise (Machine)|standing-calf-raise|2
Seated Calf Raise (Machine)|seated-calf-raise|2
Calf Press (Leg Press)|leg-press-calf-raise|2
Crunch|crunch|2
Cable Crunch|cable-crunch
Hanging Leg Raise|hanging-leg-raise|2
Ab Wheel Rollout|ab-wheel-rollout
Russian Twist|russian-twist|2
Plank|plank
Side Plank|side-plank
Farmers Walk|farmer-carry|2
Kettlebell Swing|kettlebell-swing|2
Burpee|burpee|3
Treadmill Run|treadmill-incline-walk|2
Rowing Machine|rowing|2
Stationary Bike|cycling|2
Stair Climber|stair-climber|2
Jump Rope|jump-rope|2
Belt Squat (Machine)|belt-squat|2
Zercher Squat|zercher-squat
Pause Squat (Barbell)|squat|2
Box Squat (Barbell)|barbell-squat-to-bench
Overhead Squat|overhead-squat
Sissy Squat|sissy-squat|2
Cossack Squat|cossack-squat|2
Pistol Squat|pistol-squat|2
Step Up (Dumbbell)|step-up|2
Nordic Hamstring Curl|nordic-hamstring-curl|2
Single Leg RDL (Dumbbell)|single-leg-romanian-deadlift|2
Rack Pull|rack-pull
Trap Bar Deadlift|trap-bar-deadlift|2
Reverse Hyperextension|reverse-hyperextension
Cable Pull Through|cable-pull-through|2
Frog Pump|frog-pump|2
Meadows Row|meadows-row|2
Kroc Row|one-arm-dumbbell-row|2
Inverted Row|inverted-row
Pullover (Dumbbell)|dumbbell-pullover
Muscle Up|muscle-up
Weighted Pull Up|weighted-pull-up|2
Landmine Press|landmine-press|2
Push Press|push-press|2
Handstand Push Up|handstand-push-up|2
Band Pull Apart|band-pull-apart|2
Spider Curl|spider-curl|2
Drag Curl|drag-curl|2
Zottman Curl|zottman-curl
Reverse Curl (Barbell)|reverse-curl|2
JM Press|jm-press
Tate Press|tate-press
Ring Dip|ring-dip
Diamond Push Up|diamond-push-up|2
Spoto Press|bench-press|2
Dead Hang|dead-hang
Tibialis Raise|tib-raise
Donkey Calf Raise|donkey-calf-raise
Copenhagen Plank|copenhagen-plank
Dragon Flag|dragon-flag
L-Sit|l-sit
Hollow Body Hold|hollow-hold
Pallof Press|pallof-press|2
Dead Bug|dead-bug|2
Cable Woodchop|cable-woodchop|2
Battle Ropes|battle-ropes|2
Assault Bike|assault-bike|2
Ski Erg|skierg|2
Elliptical|elliptical|2
Ankle Circles|ankle-circles
Arm Circles|arm-circles
Barbell Glute Bridge|barbell-glute-bridge
Barbell Hack Squat|barbell-hack-squat
Barbell Lunge|barbell-lunge
Barbell Rear Delt Row|barbell-rear-delt-row
Barbell Seated Calf Raise|barbell-seated-calf-raise
Barbell Squat To A Bench|barbell-squat-to-bench
Barbell Step Ups|barbell-step-up
Bench Dips|bench-dip
Bent-Arm Dumbbell Pullover|dumbbell-bent-arm-pullover
Bodyweight Squat|bodyweight-squat
Cable Incline Pushdown|incline-cable-pushdown
Cable Incline Triceps Extension|incline-cable-triceps-extension
Cable Internal Rotation|cable-internal-rotation
Cable Lying Triceps Extension|lying-cable-triceps-extension
Cable One Arm Tricep Extension|one-arm-cable-triceps-extension
Cable Preacher Curl|cable-preacher-curl
Cable Rear Delt Fly|cable-rear-delt-fly
Cable Shrugs|cable-shrug
Child's Pose|child-s-pose
Close-Grip EZ Bar Curl|close-grip-ez-bar-curl
Cross-Body Crunch|cross-body-crunch
Decline Close-Grip Bench To Skull Crusher|decline-close-grip-bench-to-skull-crusher
Decline Crunch|decline-crunch
Decline Dumbbell Flyes|decline-dumbbell-fly
Decline Dumbbell Triceps Extension|decline-dumbbell-triceps-extension
Decline EZ Bar Triceps Extension|decline-ez-bar-triceps-extension
Decline Oblique Crunch|decline-oblique-crunch
Decline Push-Up|decline-push-up
Dumbbell One-Arm Shoulder Press|one-arm-dumbbell-shoulder-press
Dumbbell One-Arm Triceps Extension|one-arm-dumbbell-triceps-extension
Dumbbell One-Arm Upright Row|one-arm-dumbbell-upright-row
Dumbbell Prone Incline Curl|prone-incline-dumbbell-curl
Dumbbell Shoulder Press|dumbbell-shoulder-press
Dumbbell Side Bend|dumbbell-side-bend
Dumbbell Squat|dumbbell-squat
Dumbbell Squat To A Bench|dumbbell-squat-to-bench
Exercise Ball Pull-In|exercise-ball-pull-in
Flat Bench Cable Flyes|flat-bench-cable-fly
Flexor Incline Dumbbell Curls|flexor-incline-dumbbell-curl
Front Cable Raise|cable-front-raise
Front Plate Raise|plate-front-raise
Hamstring Stretch|hamstring-stretch
High Knees|high-knees
Hiking|hiking
Inchworm|inchworm
Incline Barbell Triceps Extension|incline-barbell-triceps-extension
Incline Cable Flye|incline-cable-fly
Incline Dumbbell Flyes|incline-dumbbell-fly
Incline Dumbbell Flyes - With A Twist|incline-dumbbell-fly-with-twist
Incline Push-Up|incline-push-up
Iron Cross|dumbbell-iron-cross
Jefferson Squats|jefferson-squat
Knee Circles|knee-circles
Kneeling Cable Triceps Extension|kneeling-cable-triceps-extension
Low Cable Triceps Extension|low-cable-triceps-extension
Lying Cable Curl|lying-cable-curl
Machine Bicep Curl|machine-bicep-curl
Machine Triceps Extension|machine-triceps-extension
Narrow Stance Hack Squats|narrow-stance-hack-squat
Narrow Stance Leg Press|narrow-stance-leg-press
One-Arm Side Deadlift|one-arm-side-deadlift
One Arm Dumbbell Bench Press|one-arm-dumbbell-bench-press
One Arm Dumbbell Preacher Curl|one-arm-dumbbell-preacher-curl
One Arm Pronated Dumbbell Triceps Extension|pronated-one-arm-dumbbell-triceps-extension
One Arm Supinated Dumbbell Triceps Extension|supinated-one-arm-dumbbell-triceps-extension
One Leg Barbell Squat|barbell-single-leg-squat
Overhead Cable Curl|overhead-cable-curl
Push-Up Wide|wide-push-up
Reverse Crunch|reverse-crunch
Reverse Flyes|reverse-fly
Reverse Grip Triceps Pushdown|reverse-grip-triceps-pushdown
Reverse Plate Curls|reverse-plate-curl
Scapular Pull-Up|scapular-pull
Seated Dumbbell Curl|seated-dumbbell-curl
Single-Arm Push-Up|one-arm-push-up
Single Leg Glute Bridge|single-leg-glute-bridge
Smith Machine Close-Grip Bench Press|smith-machine-close-grip-bench-press
Smith Machine Incline Bench Press|smith-machine-incline-bench-press
Smith Machine Reverse Calf Raises|smith-machine-reverse-calf-raise
Smith Machine Upright Row|smith-machine-upright-row
Speed Squats|speed-squat
Standing Barbell Calf Raise|barbell-standing-calf-raise
Standing Dumbbell Press|standing-dumbbell-press
Standing Leg Curl|standing-leg-curl
Standing Overhead Barbell Triceps Extension|standing-overhead-barbell-triceps-extension
Standing Towel Triceps Extension|standing-towel-triceps-extension
Superman|superman
Upright Cable Row|cable-upright-row
Weighted Ball Side Bend|weighted-ball-side-bend
Weighted Crunches|weighted-crunch
Wide-Grip Decline Barbell Pullover|wide-grip-decline-barbell-pullover
Wide Stance Barbell Squat|wide-stance-barbell-squat
World's Greatest Stretch|world-s-greatest-stretch
`;
const V = '?1'; // raise this when a drawing changes: saved copies are kept for good
const norm = s => String(s || '').trim().toLowerCase();
/** The words of a name in any order, so "Dumbbell Bench Press" also finds "Bench Press (Dumbbell)". */
export const artKey = s => (norm(s).match(/[a-z0-9]+/g) || []).sort().join(' ');
export const ART = LIST.trim().split('\n').map(l => { const [name, file, n] = l.split('|'); return { name, file, n: +n || 1 }; });
const byKey = new Map(ART.map(a => [artKey(a.name), a]));
/** { thumb, imgs } for an exercise, or null when there is no drawing of it. */
export function artFor(name) {
  const a = byKey.get(artKey(name));
  return a ? { thumb: `/ex/t/${a.file}.webp${V}`, imgs: Array.from({ length: a.n }, (_, i) => `/ex/${a.file}${i ? '-' + (i + 1) : ''}.svg${V}`) } : null;
}
let kept = false;
/** Saves the drawings of the exercises you use, so they show in a gym with no signal. Once per visit, a few at a time. */
export async function keepArt(names) {
  if (kept || !names.length || !navigator.onLine || !navigator.serviceWorker?.controller || !('caches' in self)) return;
  kept = true;
  const urls = [...new Set(names.flatMap(n => { const a = artFor(n); return a ? [a.thumb, ...a.imgs] : []; }))].slice(0, 200);
  const next = async () => { for (let u; (u = urls.shift());) { try { if (!(await caches.match(u))) await fetch(u); } catch { return; } } };
  await Promise.all([next(), next(), next()]);
}
