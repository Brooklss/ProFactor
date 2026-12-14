// Strength training model: exercise library, history index, personal records,
// estimated 1RM and progressive-overload suggestions. Weights are stored in kg.
import { S, list, ver, put } from './store.js';
import { today, addDays, dstr, parseD, kgTo, r1 } from './util.js';

// name|muscle|equipment|type   type: wr = weight×reps, bw = bodyweight reps (+ optional load), dur = seconds, car = distance/time
const LIB = `
Bench Press (Barbell)|Chest|Barbell|wr
Incline Bench Press (Barbell)|Chest|Barbell|wr
Decline Bench Press (Barbell)|Chest|Barbell|wr
Bench Press (Dumbbell)|Chest|Dumbbell|wr
Incline Bench Press (Dumbbell)|Chest|Dumbbell|wr
Bench Press (Smith Machine)|Chest|Smith|wr
Chest Press (Machine)|Chest|Machine|wr
Chest Fly (Dumbbell)|Chest|Dumbbell|wr
Cable Fly|Chest|Cable|wr
Pec Deck (Machine)|Chest|Machine|wr
Push Up|Chest|Bodyweight|bw
Chest Dip|Chest|Bodyweight|bw
Deadlift (Barbell)|Back|Barbell|wr
Romanian Deadlift (Barbell)|Hamstrings|Barbell|wr
Romanian Deadlift (Dumbbell)|Hamstrings|Dumbbell|wr
Bent Over Row (Barbell)|Back|Barbell|wr
Pendlay Row (Barbell)|Back|Barbell|wr
Dumbbell Row|Back|Dumbbell|wr
Seated Cable Row|Back|Cable|wr
T-Bar Row|Back|Machine|wr
Chest Supported Row (Machine)|Back|Machine|wr
Lat Pulldown (Cable)|Back|Cable|wr
Close Grip Lat Pulldown|Back|Cable|wr
Pull Up|Back|Bodyweight|bw
Chin Up|Back|Bodyweight|bw
Assisted Pull Up (Machine)|Back|Machine|wr
Straight Arm Pulldown|Back|Cable|wr
Back Extension|Back|Bodyweight|bw
Shrug (Barbell)|Traps|Barbell|wr
Shrug (Dumbbell)|Traps|Dumbbell|wr
Overhead Press (Barbell)|Shoulders|Barbell|wr
Seated Shoulder Press (Dumbbell)|Shoulders|Dumbbell|wr
Shoulder Press (Machine)|Shoulders|Machine|wr
Arnold Press (Dumbbell)|Shoulders|Dumbbell|wr
Lateral Raise (Dumbbell)|Shoulders|Dumbbell|wr
Lateral Raise (Cable)|Shoulders|Cable|wr
Lateral Raise (Machine)|Shoulders|Machine|wr
Front Raise (Dumbbell)|Shoulders|Dumbbell|wr
Rear Delt Fly (Dumbbell)|Shoulders|Dumbbell|wr
Reverse Fly (Machine)|Shoulders|Machine|wr
Face Pull (Cable)|Shoulders|Cable|wr
Upright Row (Barbell)|Shoulders|Barbell|wr
Bicep Curl (Barbell)|Biceps|Barbell|wr
Bicep Curl (Dumbbell)|Biceps|Dumbbell|wr
EZ Bar Curl|Biceps|Barbell|wr
Hammer Curl (Dumbbell)|Biceps|Dumbbell|wr
Preacher Curl (Machine)|Biceps|Machine|wr
Preacher Curl (EZ Bar)|Biceps|Barbell|wr
Incline Curl (Dumbbell)|Biceps|Dumbbell|wr
Bicep Curl (Cable)|Biceps|Cable|wr
Concentration Curl|Biceps|Dumbbell|wr
Triceps Pushdown (Cable)|Triceps|Cable|wr
Triceps Rope Pushdown|Triceps|Cable|wr
Overhead Triceps Extension (Cable)|Triceps|Cable|wr
Overhead Triceps Extension (Dumbbell)|Triceps|Dumbbell|wr
Skullcrusher (EZ Bar)|Triceps|Barbell|wr
Close Grip Bench Press|Triceps|Barbell|wr
Triceps Dip|Triceps|Bodyweight|bw
Triceps Kickback (Dumbbell)|Triceps|Dumbbell|wr
Squat (Barbell)|Quads|Barbell|wr
Front Squat (Barbell)|Quads|Barbell|wr
Goblet Squat|Quads|Dumbbell|wr
Hack Squat (Machine)|Quads|Machine|wr
Leg Press (Machine)|Quads|Machine|wr
Bulgarian Split Squat|Quads|Dumbbell|wr
Lunge (Dumbbell)|Quads|Dumbbell|wr
Walking Lunge|Quads|Dumbbell|wr
Leg Extension (Machine)|Quads|Machine|wr
Smith Machine Squat|Quads|Smith|wr
Lying Leg Curl (Machine)|Hamstrings|Machine|wr
Seated Leg Curl (Machine)|Hamstrings|Machine|wr
Good Morning (Barbell)|Hamstrings|Barbell|wr
Hip Thrust (Barbell)|Glutes|Barbell|wr
Hip Thrust (Machine)|Glutes|Machine|wr
Glute Bridge|Glutes|Bodyweight|bw
Cable Kickback|Glutes|Cable|wr
Hip Abduction (Machine)|Glutes|Machine|wr
Hip Adduction (Machine)|Quads|Machine|wr
Sumo Deadlift (Barbell)|Glutes|Barbell|wr
Standing Calf Raise (Machine)|Calves|Machine|wr
Seated Calf Raise (Machine)|Calves|Machine|wr
Calf Press (Leg Press)|Calves|Machine|wr
Crunch|Abs|Bodyweight|bw
Cable Crunch|Abs|Cable|wr
Hanging Leg Raise|Abs|Bodyweight|bw
Ab Wheel Rollout|Abs|Bodyweight|bw
Russian Twist|Abs|Bodyweight|bw
Plank|Abs|Bodyweight|dur
Side Plank|Abs|Bodyweight|dur
Farmers Walk|Forearms|Dumbbell|wr
Wrist Curl (Dumbbell)|Forearms|Dumbbell|wr
Kettlebell Swing|Glutes|Kettlebell|wr
Clean and Press|Full body|Barbell|wr
Power Clean|Full body|Barbell|wr
Thruster (Barbell)|Full body|Barbell|wr
Burpee|Full body|Bodyweight|bw
Treadmill Run|Cardio|Machine|car
Rowing Machine|Cardio|Machine|car
Stationary Bike|Cardio|Machine|car
Stair Climber|Cardio|Machine|car
Jump Rope|Cardio|Other|dur
Pendulum Squat (Machine)|Quads|Machine|wr
Belt Squat (Machine)|Quads|Machine|wr
Safety Bar Squat|Quads|Barbell|wr
Zercher Squat|Quads|Barbell|wr
Pause Squat (Barbell)|Quads|Barbell|wr
Box Squat (Barbell)|Quads|Barbell|wr
Overhead Squat|Full body|Barbell|wr
Sissy Squat|Quads|Bodyweight|bw
Cossack Squat|Quads|Bodyweight|bw
Pistol Squat|Quads|Bodyweight|bw
Reverse Nordic|Quads|Bodyweight|bw
Step Up (Dumbbell)|Quads|Dumbbell|wr
Nordic Hamstring Curl|Hamstrings|Bodyweight|bw
Glute Ham Raise|Hamstrings|Bodyweight|bw
Single Leg RDL (Dumbbell)|Hamstrings|Dumbbell|wr
Stiff Leg Deadlift (Barbell)|Hamstrings|Barbell|wr
Deficit Deadlift|Back|Barbell|wr
Rack Pull|Back|Barbell|wr
Trap Bar Deadlift|Back|Barbell|wr
Snatch Grip Deadlift|Back|Barbell|wr
Jefferson Curl|Back|Barbell|wr
Reverse Hyperextension|Glutes|Machine|wr
Cable Pull Through|Glutes|Cable|wr
Frog Pump|Glutes|Bodyweight|bw
Seal Row|Back|Barbell|wr
Meadows Row|Back|Barbell|wr
Kroc Row|Back|Dumbbell|wr
Inverted Row|Back|Bodyweight|bw
Pullover (Dumbbell)|Back|Dumbbell|wr
Pullover (Machine)|Back|Machine|wr
Muscle Up|Back|Bodyweight|bw
Weighted Pull Up|Back|Bodyweight|bw
Rope Climb|Back|Other|bw
Landmine Press|Shoulders|Barbell|wr
Viking Press|Shoulders|Machine|wr
Push Press|Shoulders|Barbell|wr
Z Press|Shoulders|Barbell|wr
Handstand Push Up|Shoulders|Bodyweight|bw
Cuban Press|Shoulders|Dumbbell|wr
Y Raise|Shoulders|Dumbbell|wr
Lu Raise|Shoulders|Dumbbell|wr
Band Pull Apart|Shoulders|Band|bw
External Rotation (Cable)|Shoulders|Cable|wr
Kelso Shrug|Traps|Barbell|wr
Bayesian Curl (Cable)|Biceps|Cable|wr
Spider Curl|Biceps|Dumbbell|wr
Drag Curl|Biceps|Barbell|wr
Zottman Curl|Biceps|Dumbbell|wr
Waiter Curl|Biceps|Dumbbell|wr
Reverse Curl (Barbell)|Forearms|Barbell|wr
JM Press|Triceps|Barbell|wr
Tate Press|Triceps|Dumbbell|wr
Ring Dip|Triceps|Bodyweight|bw
Diamond Push Up|Triceps|Bodyweight|bw
Larsen Press|Chest|Barbell|wr
Spoto Press|Chest|Barbell|wr
Floor Press (Barbell)|Chest|Barbell|wr
Svend Press|Chest|Other|wr
Deficit Push Up|Chest|Bodyweight|bw
Wrist Roller|Forearms|Other|wr
Plate Pinch|Forearms|Other|dur
Dead Hang|Forearms|Bodyweight|dur
Tibialis Raise|Calves|Bodyweight|bw
Donkey Calf Raise|Calves|Machine|wr
Copenhagen Plank|Abs|Bodyweight|dur
Dragon Flag|Abs|Bodyweight|bw
L-Sit|Abs|Bodyweight|dur
Hollow Body Hold|Abs|Bodyweight|dur
Pallof Press|Abs|Cable|wr
Dead Bug|Abs|Bodyweight|bw
Cable Woodchop|Abs|Cable|wr
Neck Curl (Plate)|Traps|Other|wr
Turkish Get Up|Full body|Kettlebell|wr
Snatch (Barbell)|Full body|Barbell|wr
Clean and Jerk|Full body|Barbell|wr
Hang Clean|Full body|Barbell|wr
Box Jump|Full body|Bodyweight|bw
Medicine Ball Slam|Full body|Other|wr
Sled Push|Full body|Other|wr
Yoke Walk|Full body|Other|wr
Atlas Stone|Full body|Other|wr
Tire Flip|Full body|Other|bw
Sandbag Carry|Full body|Other|wr
Battle Ropes|Cardio|Other|dur
Assault Bike|Cardio|Machine|car
Ski Erg|Cardio|Machine|car
Elliptical|Cardio|Machine|car
`;
export const MUSCLES = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Quads', 'Hamstrings', 'Glutes', 'Calves', 'Abs', 'Traps', 'Forearms', 'Full body', 'Cardio'];
export const EQUIPMENT = ['Barbell', 'Dumbbell', 'Machine', 'Cable', 'Bodyweight', 'Kettlebell', 'Smith', 'Band', 'Other'];
export const LIBRARY = LIB.trim().split('\n').map(l => { const [name, muscle, equip, type] = l.split('|'); return { name, muscle, equip, type }; });

// Order matters: the first match wins, so specific patterns come before broad ones
// (e.g. "Chest Supported Row" is a row → Back, "Leg Curl" → Hamstrings, "Rowing Machine" → Cardio).
const KEYWORDS = [
  [/rowing machine|\brower\b|\berg\b|treadmill|elliptic|stair ?climb|stair ?master|assault bike|air bike|stationary bike|exercise bike|spin bike|jump ?rope|skipping|swim/i, 'Cardio'],
  [/battle rope/i, 'Cardio'], [/box jump|ball slam|sled|carry|yoke|atlas|tire flip|overhead squat/i, 'Full body'],
  [/calf|calves|tibialis/i, 'Calves'], [/shrug|neck/i, 'Traps'], [/reverse nordic/i, 'Quads'], [/sumo deadlift|reverse hyper/i, 'Glutes'], [/jefferson|rope climb/i, 'Back'],
  [/handstand|viking|z press|cuban|lu raise/i, 'Shoulders'], [/diamond push|close[- ]?grip (bench|press|push)/i, 'Triceps'], [/cable cross|larsen|spoto/i, 'Chest'],
  [/leg curl|hamstring|nordic|\brdl\b|romanian|stiff[- ]?leg|good ?morning|glute[- ]?ham/i, 'Hamstrings'],
  [/wrist|farmer|gripper|grip trainer|reverse curl|forearm|dead ?hang|plate pinch/i, 'Forearms'],
  [/face ?pull|upright row|rear delt|reverse fly|reverse pec|lateral raise|side raise|front raise|\by raise|shoulder press|overhead press|military|arnold|\bdelt|\bohp\b|push press|landmine press|pull ?apart|external rotation/i, 'Shoulders'],
  [/chest dip|pec dip/i, 'Chest'],
  [/\brows?\b|pulldown|pull[- ]?down|pull[- ]?ups?\b|chin[- ]?ups?\b|\blats?\b|pullover|back ext|hyperextension|deadlift|rack pull|muscle[- ]?up/i, 'Back'],
  [/tricep|pushdown|push[- ]?down|skull|close[- ]?grip bench|\bdips?\b|jm press|tate press|french press/i, 'Triceps'],
  [/curl|bicep/i, 'Biceps'],
  [/crunch|plank|\bab\b|\babs\b|sit[- ]?up|leg raise|knee raise|rollout|dragon flag|dead ?bug|hollow|v[- ]?up|oblique|pallof|l[- ]?sit/i, 'Abs'],
  [/bench|chest|\bfly|flye|pec\b|pec deck|push[- ]?ups?\b|incline press|decline press|floor press|svend/i, 'Chest'],
  [/hip thrust|glute|abduct|bridge|kickback|pull[- ]?through|frog pump|hip extension/i, 'Glutes'],
  [/squat|leg press|lunge|leg extension|split|step[- ]?up|hack|adduct|sissy|quad/i, 'Quads'],
  [/twist|core|woodchop/i, 'Abs'],
  [/\brun|jog|bike|cycl|walk|hike|sprint|cardio/i, 'Cardio'],
  [/kettlebell swing|hip hinge/i, 'Glutes'], [/clean|snatch|jerk|thruster|burpee|get[- ]?up|swing/i, 'Full body'],
];
const norm = s => String(s || '').trim().toLowerCase();

// Photos come from the public-domain Free Exercise DB (github.com/yuhonas/free-exercise-db), loaded on demand.
const IMG = {
  'Bench Press (Barbell)': 'Barbell_Bench_Press_-_Medium_Grip', 'Incline Bench Press (Barbell)': 'Barbell_Incline_Bench_Press_-_Medium_Grip',
  'Decline Bench Press (Barbell)': 'Decline_Barbell_Bench_Press', 'Bench Press (Dumbbell)': 'Dumbbell_Bench_Press', 'Incline Bench Press (Dumbbell)': 'Incline_Dumbbell_Press',
  'Bench Press (Smith Machine)': 'Smith_Machine_Bench_Press', 'Chest Press (Machine)': 'Leverage_Chest_Press', 'Chest Fly (Dumbbell)': 'Dumbbell_Flyes', 'Cable Fly': 'Cable_Crossover',
  'Pec Deck (Machine)': 'Butterfly', 'Push Up': 'Pushups', 'Chest Dip': 'Dips_-_Chest_Version', 'Deadlift (Barbell)': 'Barbell_Deadlift', 'Romanian Deadlift (Barbell)': 'Romanian_Deadlift',
  'Romanian Deadlift (Dumbbell)': 'Stiff-Legged_Dumbbell_Deadlift', 'Bent Over Row (Barbell)': 'Bent_Over_Barbell_Row', 'Pendlay Row (Barbell)': 'Bent_Over_Barbell_Row',
  'Dumbbell Row': 'One-Arm_Dumbbell_Row', 'Seated Cable Row': 'Seated_Cable_Rows', 'T-Bar Row': 'T-Bar_Row_with_Handle', 'Chest Supported Row (Machine)': 'Leverage_Iso_Row',
  'Lat Pulldown (Cable)': 'Wide-Grip_Lat_Pulldown', 'Close Grip Lat Pulldown': 'Close-Grip_Front_Lat_Pulldown', 'Pull Up': 'Pullups', 'Chin Up': 'Chin-Up',
  'Assisted Pull Up (Machine)': 'Band_Assisted_Pull-Up', 'Straight Arm Pulldown': 'Straight-Arm_Pulldown', 'Back Extension': 'Hyperextensions_Back_Extensions',
  'Shrug (Barbell)': 'Barbell_Shrug', 'Shrug (Dumbbell)': 'Dumbbell_Shrug', 'Overhead Press (Barbell)': 'Standing_Military_Press', 'Seated Shoulder Press (Dumbbell)': 'Seated_Dumbbell_Press',
  'Shoulder Press (Machine)': 'Machine_Shoulder_Military_Press', 'Arnold Press (Dumbbell)': 'Arnold_Dumbbell_Press', 'Lateral Raise (Dumbbell)': 'Side_Lateral_Raise',
  'Lateral Raise (Cable)': 'Standing_Low-Pulley_Deltoid_Raise', 'Lateral Raise (Machine)': 'Cable_Seated_Lateral_Raise', 'Front Raise (Dumbbell)': 'Front_Dumbbell_Raise',
  'Rear Delt Fly (Dumbbell)': 'Seated_Bent-Over_Rear_Delt_Raise', 'Reverse Fly (Machine)': 'Reverse_Machine_Flyes', 'Face Pull (Cable)': 'Face_Pull', 'Upright Row (Barbell)': 'Upright_Barbell_Row',
  'Bicep Curl (Barbell)': 'Barbell_Curl', 'Bicep Curl (Dumbbell)': 'Dumbbell_Bicep_Curl', 'EZ Bar Curl': 'EZ-Bar_Curl', 'Hammer Curl (Dumbbell)': 'Hammer_Curls',
  'Preacher Curl (Machine)': 'Machine_Preacher_Curls', 'Preacher Curl (EZ Bar)': 'Preacher_Curl', 'Incline Curl (Dumbbell)': 'Incline_Dumbbell_Curl', 'Bicep Curl (Cable)': 'Standing_Biceps_Cable_Curl',
  'Concentration Curl': 'Concentration_Curls', 'Triceps Pushdown (Cable)': 'Triceps_Pushdown', 'Triceps Rope Pushdown': 'Triceps_Pushdown_-_Rope_Attachment',
  'Overhead Triceps Extension (Cable)': 'Cable_Rope_Overhead_Triceps_Extension', 'Overhead Triceps Extension (Dumbbell)': 'Standing_Dumbbell_Triceps_Extension',
  'Skullcrusher (EZ Bar)': 'EZ-Bar_Skullcrusher', 'Close Grip Bench Press': 'Close-Grip_Barbell_Bench_Press', 'Triceps Dip': 'Dips_-_Triceps_Version', 'Triceps Kickback (Dumbbell)': 'Tricep_Dumbbell_Kickback',
  'Squat (Barbell)': 'Barbell_Squat', 'Front Squat (Barbell)': 'Front_Barbell_Squat', 'Goblet Squat': 'Goblet_Squat', 'Hack Squat (Machine)': 'Hack_Squat', 'Leg Press (Machine)': 'Leg_Press',
  'Bulgarian Split Squat': 'Split_Squat_with_Dumbbells', 'Lunge (Dumbbell)': 'Dumbbell_Lunges', 'Walking Lunge': 'Bodyweight_Walking_Lunge', 'Leg Extension (Machine)': 'Leg_Extensions',
  'Smith Machine Squat': 'Smith_Machine_Squat', 'Lying Leg Curl (Machine)': 'Lying_Leg_Curls', 'Seated Leg Curl (Machine)': 'Seated_Leg_Curl', 'Good Morning (Barbell)': 'Good_Morning',
  'Hip Thrust (Barbell)': 'Barbell_Hip_Thrust', 'Hip Thrust (Machine)': 'Smith_Machine_Hip_Raise', 'Glute Bridge': 'Butt_Lift_Bridge', 'Cable Kickback': 'One-Legged_Cable_Kickback',
  'Hip Abduction (Machine)': 'Thigh_Abductor', 'Hip Adduction (Machine)': 'Thigh_Adductor', 'Sumo Deadlift (Barbell)': 'Sumo_Deadlift', 'Standing Calf Raise (Machine)': 'Standing_Calf_Raises',
  'Seated Calf Raise (Machine)': 'Seated_Calf_Raise', 'Calf Press (Leg Press)': 'Calf_Press_On_The_Leg_Press_Machine', 'Crunch': 'Crunches', 'Cable Crunch': 'Cable_Crunch',
  'Hanging Leg Raise': 'Hanging_Leg_Raise', 'Ab Wheel Rollout': 'Ab_Roller', 'Russian Twist': 'Russian_Twist', 'Plank': 'Plank', 'Side Plank': 'Side_Bridge', 'Farmers Walk': 'Farmers_Walk',
  'Wrist Curl (Dumbbell)': 'Seated_Dumbbell_Palms-Up_Wrist_Curl', 'Kettlebell Swing': 'One-Arm_Kettlebell_Swings', 'Clean and Press': 'Clean_and_Press', 'Power Clean': 'Power_Clean',
  'Thruster (Barbell)': 'Kettlebell_Thruster', 'Burpee': 'Burpees', 'Treadmill Run': 'Running_Treadmill', 'Rowing Machine': 'Rowing_Stationary', 'Stationary Bike': 'Bicycling_Stationary',
  'Stair Climber': 'Stairmaster', 'Jump Rope': 'Rope_Jumping',
  'Zercher Squat': 'Zercher_Squats', 'Box Squat (Barbell)': 'Box_Squat', 'Pause Squat (Barbell)': 'Barbell_Full_Squat', 'Overhead Squat': 'Overhead_Squat', 'Sissy Squat': 'Weighted_Sissy_Squat',
  'Pistol Squat': 'Kettlebell_Pistol_Squat', 'Step Up (Dumbbell)': 'Dumbbell_Step_Ups', 'Nordic Hamstring Curl': 'Natural_Glute_Ham_Raise', 'Glute Ham Raise': 'Glute_Ham_Raise',
  'Single Leg RDL (Dumbbell)': 'Kettlebell_One-Legged_Deadlift', 'Stiff Leg Deadlift (Barbell)': 'Stiff-Legged_Barbell_Deadlift', 'Deficit Deadlift': 'Deficit_Deadlift', 'Rack Pull': 'Rack_Pulls',
  'Trap Bar Deadlift': 'Trap_Bar_Deadlift', 'Snatch Grip Deadlift': 'Snatch_Deadlift', 'Reverse Hyperextension': 'Reverse_Hyperextension', 'Cable Pull Through': 'Pull_Through',
  'Meadows Row': 'One-Arm_Long_Bar_Row', 'Seal Row': 'Lying_Cambered_Barbell_Row', 'Kroc Row': 'One-Arm_Dumbbell_Row', 'Inverted Row': 'Inverted_Row', 'Pullover (Dumbbell)': 'Straight-Arm_Dumbbell_Pullover',
  'Muscle Up': 'Muscle_Up', 'Weighted Pull Up': 'Weighted_Pull_Ups', 'Rope Climb': 'Rope_Climb', 'Push Press': 'Push_Press', 'Z Press': 'Seated_Barbell_Military_Press',
  'Handstand Push Up': 'Handstand_Push-Ups', 'Cuban Press': 'Cuban_Press', 'Band Pull Apart': 'Band_Pull_Apart', 'External Rotation (Cable)': 'External_Rotation_with_Cable',
  'Spider Curl': 'Spider_Curl', 'Drag Curl': 'Drag_Curl', 'Zottman Curl': 'Zottman_Curl', 'Reverse Curl (Barbell)': 'Reverse_Barbell_Curl', 'JM Press': 'JM_Press', 'Tate Press': 'Tate_Press',
  'Ring Dip': 'Ring_Dips', 'Diamond Push Up': 'Push-Ups_-_Close_Triceps_Position', 'Floor Press (Barbell)': 'Floor_Press', 'Svend Press': 'Svend_Press', 'Spoto Press': 'Barbell_Bench_Press_-_Medium_Grip',
  'Wrist Roller': 'Wrist_Roller', 'Plate Pinch': 'Plate_Pinch', 'Donkey Calf Raise': 'Donkey_Calf_Raises', 'Pallof Press': 'Pallof_Press', 'Dead Bug': 'Dead_Bug',
  'Cable Woodchop': 'Standing_Cable_Wood_Chop', 'Neck Curl (Plate)': 'Lying_Face_Up_Plate_Neck_Resistance', 'Turkish Get Up': 'Kettlebell_Turkish_Get-Up_Squat_style',
  'Snatch (Barbell)': 'Snatch', 'Clean and Jerk': 'Clean_and_Jerk', 'Hang Clean': 'Hang_Clean', 'Box Jump': 'Front_Box_Jump', 'Medicine Ball Slam': 'Overhead_Slam',
  'Sled Push': 'Sled_Push', 'Yoke Walk': 'Yoke_Walk', 'Atlas Stone': 'Atlas_Stones', 'Tire Flip': 'Tire_Flip', 'Battle Ropes': 'Battling_Ropes', 'Assault Bike': 'Air_Bike',
  'Elliptical': 'Elliptical_Trainer', 'Landmine Press': 'Landmine_Linear_Jammer',
};
const EXT_BASE = 'https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/';
const MUSCLE_MAP = { abdominals: 'Abs', hamstrings: 'Hamstrings', adductors: 'Quads', abductors: 'Glutes', quadriceps: 'Quads', biceps: 'Biceps', shoulders: 'Shoulders', chest: 'Chest',
  'middle back': 'Back', lats: 'Back', 'lower back': 'Back', calves: 'Calves', glutes: 'Glutes', triceps: 'Triceps', traps: 'Traps', forearms: 'Forearms', neck: 'Traps' };
const EQUIP_MAP = { barbell: 'Barbell', 'e-z curl bar': 'Barbell', dumbbell: 'Dumbbell', machine: 'Machine', cable: 'Cable', 'body only': 'Bodyweight', kettlebells: 'Kettlebell', bands: 'Band' };
let EXT = null, extById = new Map(), extLoading = null, extVer = 0;
const imgIdFor = new Map(Object.entries(IMG).map(([k, v]) => [k.toLowerCase(), v]));
const usedIds = new Set(Object.values(IMG));
/** Loads the big exercise library (880 exercises with photos and how-to steps). Cached for offline use. */
export function loadExtLibrary() {
  if (EXT || extLoading) return extLoading || Promise.resolve(EXT);
  extLoading = (async () => {
    const url = EXT_BASE + 'dist/exercises.json';
    let res = null;
    try { res = await fetch(url); } catch { }
    if (!res?.ok && 'caches' in self) res = await caches.match(url);
    if (!res?.ok) { extLoading = null; return null; }
    const arr = await res.json();
    EXT = arr.map(e => {
      const cat = e.category;
      const muscle = cat === 'cardio' ? 'Cardio' : MUSCLE_MAP[e.primaryMuscles?.[0]] || 'Full body';
      const equip = EQUIP_MAP[e.equipment] || 'Other';
      const type = cat === 'cardio' ? 'car' : cat === 'stretching' ? 'dur' : (equip === 'Bodyweight' || (!e.equipment && cat === 'plyometrics')) ? 'bw' : 'wr';
      return { name: e.name.replace(/\s+/g, ' ').trim(), muscle, equip, type, ext: true, xid: e.id, cat, level: e.level, steps: e.instructions || [],
        prim: e.primaryMuscles || [], sec: e.secondaryMuscles || [], imgs: (e.images || []).map(p => EXT_BASE + 'exercises/' + p) };
    });
    extById = new Map(EXT.map(e => [e.xid, e]));
    extVer++; memo = null;
    window.dispatchEvent(new Event('pf:render'));
    return EXT;
  })();
  return extLoading;
}
export const extLoaded = () => !!EXT;
/** Photo URLs (start and end position) for an exercise, or [] if there is none. */
export const photoKey = name => norm(name).slice(0, 80);
/** A photo the user picked for this exercise (synced), or null. */
export function customPhoto(name) { const r = S().exphotos?.[photoKey(name)]; return r && !r.del && (r.img || r.url || r.imgs?.length) ? r : null; }
export function exImages(name) {
  const c = customPhoto(name);
  if (c) return c.imgs?.length ? c.imgs : [c.img || c.url];
  const e = exerciseMap().get(norm(name));
  if (e?.imgs?.length) return e.imgs;
  const id = e?.xid || imgIdFor.get(norm(name));
  return id ? [EXT_BASE + `exercises/${id}/0.jpg`, EXT_BASE + `exercises/${id}/1.jpg`] : [];
}
/** How-to details (steps, muscles, level) once the library has loaded. */
export function exGuide(name) {
  const e = exerciseMap().get(norm(name));
  const id = e?.xid || imgIdFor.get(norm(name));
  return id ? extById.get(id) || null : null;
}


/** All known exercises (library + custom), by lowercase name. */
let memo = null, memoKey = '';
export function exerciseMap() {
  const key = ver() + ':' + extVer;
  if (memo && memoKey === key) return memo;
  const m = new Map();
  if (EXT) for (const e of EXT) if (!usedIds.has(e.xid)) m.set(norm(e.name), e);
  for (const e of LIBRARY) m.set(norm(e.name), { ...e, builtin: true });
  for (const e of list('exercises')) m.set(norm(e.name), { name: e.name, muscle: e.muscle || guessMuscle(e.name), equip: e.equip || 'Other', type: e.type || 'wr', custom: true, id: e.id });
  for (const [k, mu] of Object.entries(S().settings?.muscleFix || {})) { const e = m.get(k); if (e) m.set(k, { ...e, muscle: mu, fixed: true }); }
  memo = m; memoKey = key;
  return m;
}
/** Custom exercises used to start on "Chest" whatever their name. Once per exercise, move ones left on
 *  that default to the group their name points to (e.g. "Chest Supported Incline Row" → Back). */
export function fixCustomMuscles() {
  for (const e of list('exercises')) {
    if (e.mChecked) continue;
    const g = guessMuscle(e.name);
    put('exercises', e.id, { ...e, mChecked: 1, ...(e.muscle === 'Chest' && g !== 'Other' && g !== 'Chest' ? { muscle: g } : {}) });
  }
}
export function guessMuscle(name) {
  for (const [re, m] of KEYWORDS) if (re.test(name)) return m;
  return 'Other';
}
export function exInfo(name) {
  return exerciseMap().get(norm(name)) || { name, muscle: S().settings?.muscleFix?.[norm(name)] || guessMuscle(name), equip: /dumbbell/i.test(name) ? 'Dumbbell' : /barbell/i.test(name) ? 'Barbell' : /machine/i.test(name) ? 'Machine' : /cable/i.test(name) ? 'Cable' : 'Other', type: /plank|hold/i.test(name) ? 'dur' : 'wr' };
}
export const initials = name => String(name).replace(/\(.*?\)/g, '').trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() || '').join('');

// ---------- math ----------
/** Estimated one-rep max (Epley; exact for singles). */
export function e1rm(w, r) {
  if (!(w > 0) || !(r > 0)) return 0;
  if (r === 1) return w;
  return w * (1 + Math.min(r, 20) / 30);
}
export const isWork = s => s.t !== 'w';
export const setVol = s => (s.w > 0 && s.r > 0 ? s.w * s.r : 0);
export function exVolume(ex) { return ex.sets.filter(isWork).reduce((a, s) => a + setVol(s), 0); }
export function liftVolume(l) { return (l.ex || []).reduce((a, e) => a + exVolume(e), 0); }
export function liftSets(l) { return (l.ex || []).reduce((a, e) => a + e.sets.filter(isWork).length, 0); }
export function liftReps(l) { return (l.ex || []).reduce((a, e) => a + e.sets.filter(isWork).reduce((b, s) => b + (s.r || 0), 0), 0); }
export const liftMinutes = l => l.end && l.start && l.end - l.start >= 60000 ? Math.round((l.end - l.start) / 60000) : (l.min || 0);

// ---------- history index (memoized per state version) ----------
let idx = null, idxVer = -1;
export function index() {
  if (idx && idxVer === ver()) return idx;
  const lifts = list('lifts').sort((a, b) => (a.start || 0) - (b.start || 0) || (a.date < b.date ? -1 : 1));
  const byEx = new Map();
  const prs = new Map(); // liftId -> [{ex, kind, value}]
  const setPR = new Map(); // 'liftId|exIndex|setIndex' -> ['1RM', 'Weight', ...]
  for (const l of lifts) {
    const found = [];
    for (const [ei, e] of (l.ex || []).entries()) {
      const key = norm(e.n);
      const work = e.sets.filter(s => isWork(s) && (s.w > 0 || s.r > 0 || s.sec > 0));
      if (!work.length) continue;
      let best = 0, top = 0, bestSet = null, maxReps = 0, bestSetVol = 0, maxSec = 0;
      for (const s of work) {
        const v = e1rm(s.w, s.r);
        if (v > best) { best = v; bestSet = s; }
        if ((s.w || 0) > top) top = s.w;
        if ((s.r || 0) > maxReps) maxReps = s.r;
        if (setVol(s) > bestSetVol) bestSetVol = setVol(s);
        if ((s.sec || 0) > maxSec) maxSec = s.sec;
      }
      const h = { liftId: l.id, ei, date: l.date, start: l.start || 0, title: l.title, sets: e.sets, work, best, top, bestSet, maxReps, bestSetVol, maxSec, vol: exVolume(e), reps: work.reduce((a, s) => a + (s.r || 0), 0) };
      const prev = byEx.get(key);
      if (prev?.length) {
        const rec = prev.rec;
        if (best > rec.best + 0.01) found.push({ ex: e.n, kind: 'Est. 1RM', v: best });
        if (top > rec.top + 0.01) found.push({ ex: e.n, kind: 'Heaviest weight', v: top });
        if (bestSetVol > rec.bestSetVol + 0.01) found.push({ ex: e.n, kind: 'Best set volume', v: bestSetVol });
        if (!top && maxReps > rec.maxReps) found.push({ ex: e.n, kind: 'Most reps', v: maxReps });
        if (maxSec > rec.maxSec && rec.maxSec > 0) found.push({ ex: e.n, kind: 'Longest time', v: maxSec });
        // mark the one set in this session that set each record
        const mark = (st, k) => { if (!st) return; const key = `${l.id}|${ei}|${e.sets.indexOf(st)}`; if (!setPR.has(key)) setPR.set(key, []); setPR.get(key).push(k); };
        if (best > rec.best + 0.01) mark(bestSet, '1RM');
        if (top > rec.top + 0.01) mark(work.find(st => st.w === top), 'Weight');
        if (bestSetVol > rec.bestSetVol + 0.01) mark(work.find(st => setVol(st) === bestSetVol), 'Volume');
        if (!top && maxReps > rec.maxReps) mark(work.find(st => st.r === maxReps), 'Reps');
        if (maxSec > rec.maxSec && rec.maxSec > 0) mark(work.find(st => st.sec === maxSec), 'Time');
      }
      const arr = prev || Object.assign([], { rec: { best: 0, top: 0, bestSetVol: 0, maxReps: 0, maxSec: 0 }, name: e.n });
      arr.push(h);
      arr.rec = { best: Math.max(arr.rec.best, best), top: Math.max(arr.rec.top, top), bestSetVol: Math.max(arr.rec.bestSetVol, bestSetVol), maxReps: Math.max(arr.rec.maxReps, maxReps), maxSec: Math.max(arr.rec.maxSec, maxSec) };
      arr.name = e.n;
      byEx.set(key, arr);
    }
    prs.set(l.id, found);
  }
  idx = { lifts, byEx, prs, setPR };
  idxVer = ver();
  return idx;
}
export const history = name => index().byEx.get(norm(name)) || [];
export const prsFor = liftId => index().prs.get(liftId) || [];
/** Which records a logged set broke (empty if none): e.g. ['1RM', 'Weight']. */
export const setPRs = (liftId, ei, si) => index().setPR.get(`${liftId}|${ei}|${si}`) || [];
export const lastSession = (name, beforeStart = Infinity) => { const h = history(name).filter(x => x.start < beforeStart); return h[h.length - 1] || null; };

/** Best weight lifted for each rep count 1–12 (rep-max table). */
export function repMaxes(name) {
  const out = {};
  for (const h of history(name)) for (const s of h.work) {
    if (s.r >= 1 && s.r <= 15 && s.w > 0 && (!out[s.r] || s.w > out[s.r].w)) out[s.r] = { w: s.w, date: h.date };
  }
  // a heavier weight for more reps also beats fewer reps
  for (let r = 14; r >= 1; r--) if (out[r + 1] && (!out[r] || out[r + 1].w > out[r].w)) out[r] = { ...out[r + 1], implied: true };
  return out;
}

// ---------- progressive overload ----------
/** Plate step in kg for the user's units and the exercise's equipment. */
export function stepKg(equip, units) {
  if (units === 'metric') return equip === 'Dumbbell' ? 2 : 2.5;
  return (equip === 'Dumbbell' ? 5 : 5) * 0.45359237;
}
/** Round kg to the nearest loadable step in the user's display unit. */
export function roundLoad(kg, units) {
  if (units === 'metric') return Math.round(kg / 0.5) * 0.5;
  const lb = kg / 0.45359237;
  return Math.round(lb / 2.5) * 2.5 * 0.45359237;
}

/**
 * Double progression: work inside a rep range; once every working set reaches the top,
 * add the smallest load step and drop back to the bottom of the range.
 * target: { lo, hi } rep range (from the routine) or null to infer from history.
 * Returns { kind: 'add'|'reps'|'hold'|'new'|'deload', w, r, msg } with w in kg.
 */
export function suggest(name, target, beforeStart = Infinity) {
  const u = S().profile?.units || 'imperial';
  const hist = history(name).filter(x => x.start < beforeStart);
  const last = hist[hist.length - 1];
  if (!last) return { kind: 'new', msg: 'First time: pick a weight you could lift for 2–3 more reps.' };
  const info = exInfo(name);
  const work = last.work.filter(s => s.r > 0);
  if (!work.length) return null;
  if (info.type === 'bw' && !work.some(s => s.w > 0)) {
    const best = Math.max(...work.map(s => s.r));
    return { kind: 'reps', r: best + 1, msg: `Beat last time: aim for ${best + 1}+ reps on your top set.` };
  }
  const topW = Math.max(...work.map(s => s.w || 0));
  const topSets = work.filter(s => (s.w || 0) === topW);
  const lastReps = topSets.map(s => s.r);
  const range = target?.lo ? target : inferRange(lastReps);
  const allTop = lastReps.every(r => r >= range.hi);
  // plateau check: no e1RM progress in the last 4 sessions
  const recent = hist.slice(-4);
  const stalled = recent.length >= 4 && Math.max(...recent.slice(1).map(h => h.best)) <= recent[0].best * 1.005;
  if (allTop) {
    const w = roundLoad(topW + stepKg(info.equip, u), u);
    return { kind: 'add', w, r: range.lo, range, msg: `You hit ${range.hi}+ reps on every set. Add weight and aim for ${range.lo}–${range.hi} reps.` };
  }
  if (stalled) {
    return { kind: 'deload', w: roundLoad(topW * 0.9, u), r: range.hi, range, msg: 'No progress in 4 sessions. Try 10% less weight for higher reps this week, then build back up.' };
  }
  const minR = Math.min(...lastReps);
  return { kind: 'reps', w: topW, r: Math.min(range.hi, minR + 1), range, msg: `Same weight. Add a rep to your weakest set (aim for ${range.hi} reps on every set before adding weight).` };
}
function inferRange(reps) {
  const r = Math.max(...reps);
  if (r <= 5) return { lo: 3, hi: 5 };
  if (r <= 8) return { lo: 6, hi: 8 };
  if (r <= 12) return { lo: 8, hi: 12 };
  return { lo: 12, hi: 15 };
}

// ---------- aggregates ----------
export function weekStart(d) { const x = parseD(d); const dow = (x.getDay() + 6) % 7; x.setDate(x.getDate() - dow); return dstr(x); }
export function weekly(weeks = 12) {
  const end = weekStart(today());
  const out = [];
  for (let i = weeks - 1; i >= 0; i--) out.push({ x: addDays(end, -7 * i), vol: 0, sets: 0, n: 0, min: 0 });
  const m = new Map(out.map(o => [o.x, o]));
  for (const l of index().lifts) {
    const w = m.get(weekStart(l.date));
    if (!w) continue;
    w.vol += liftVolume(l); w.sets += liftSets(l); w.n++; w.min += liftMinutes(l);
  }
  return out;
}
/** Working sets per muscle group since a date. */
export function setsByMuscle(since) {
  const out = {};
  for (const l of index().lifts) {
    if (l.date < since) continue;
    for (const e of l.ex || []) {
      const m = exInfo(e.n).muscle;
      out[m] = (out[m] || 0) + e.sets.filter(isWork).length;
    }
  }
  return out;
}
export function liftDays(since) {
  const out = {};
  for (const l of index().lifts) if (!since || l.date >= since) out[l.date] = (out[l.date] || 0) + liftSets(l);
  return out;
}
export function streakWeeks() {
  const have = new Set(index().lifts.map(l => weekStart(l.date)));
  let w = weekStart(today()), n = 0;
  if (!have.has(w)) w = addDays(w, -7);
  while (have.has(w)) { n++; w = addDays(w, -7); }
  return n;
}

// ---------- display helpers ----------
export const U = () => S().profile?.units || 'imperial';
export function fmtLoad(kg, units = U()) {
  if (kg == null || !(kg > 0)) return '';
  const v = kgTo(kg, units);
  return String(Math.round(v * 10) / 10);
}
export function fmtVol(kg, units = U()) {
  const v = kgTo(kg, units);
  return v >= 100000 ? `${Math.round(v / 1000)}k` : v >= 10000 ? `${r1(v / 1000)}k` : Math.round(v).toLocaleString();
}
export function setText(s, type = 'wr', units = U()) {
  const wu = units === 'metric' ? 'kg' : 'lb';
  if (type === 'dur') return `${s.w > 0 ? fmtLoad(s.w, units) + ' ' + wu + ' · ' : ''}${s.sec || 0}s`;
  if (type === 'car') return `${s.dist ? (units === 'metric' ? r1(s.dist / 1000) + ' km' : r1(s.dist / 1609.34) + ' mi') : ''}${s.sec ? ' · ' + Math.round(s.sec / 60) + ' min' : ''}`;
  const rpe = s.rpe ? ` @${s.rpe}` : '';
  if (s.w > 0) return `${fmtLoad(s.w, units)} ${wu} × ${s.r || 0}${rpe}`;
  return `${s.r || 0} reps${rpe}`;
}

// ---------- starter routines ----------
const T = (n, sets, lo, hi, rest = 120) => ({ n, sets, lo, hi, rest });
export const TEMPLATES = [
  { name: 'Push', ex: [T('Bench Press (Barbell)', 3, 5, 8, 180), T('Seated Shoulder Press (Dumbbell)', 3, 8, 10), T('Incline Bench Press (Dumbbell)', 3, 8, 12), T('Lateral Raise (Dumbbell)', 3, 12, 15, 75), T('Triceps Rope Pushdown', 3, 10, 12, 75)] },
  { name: 'Pull', ex: [T('Deadlift (Barbell)', 3, 3, 5, 180), T('Pull Up', 3, 6, 10), T('Seated Cable Row', 3, 8, 12), T('Face Pull (Cable)', 3, 12, 15, 75), T('Hammer Curl (Dumbbell)', 3, 10, 12, 75)] },
  { name: 'Legs', ex: [T('Squat (Barbell)', 3, 5, 8, 180), T('Romanian Deadlift (Barbell)', 3, 8, 10), T('Leg Press (Machine)', 3, 10, 12), T('Lying Leg Curl (Machine)', 3, 10, 12, 75), T('Standing Calf Raise (Machine)', 4, 10, 15, 60)] },
  { name: 'Upper', ex: [T('Bench Press (Barbell)', 4, 5, 8, 180), T('Bent Over Row (Barbell)', 4, 6, 10), T('Overhead Press (Barbell)', 3, 6, 10), T('Lat Pulldown (Cable)', 3, 8, 12), T('Bicep Curl (Dumbbell)', 2, 10, 12, 60), T('Triceps Pushdown (Cable)', 2, 10, 12, 60)] },
  { name: 'Lower', ex: [T('Squat (Barbell)', 4, 5, 8, 180), T('Romanian Deadlift (Barbell)', 3, 8, 10), T('Bulgarian Split Squat', 3, 8, 12), T('Seated Leg Curl (Machine)', 3, 10, 12, 75), T('Standing Calf Raise (Machine)', 3, 10, 15, 60), T('Hanging Leg Raise', 3, 10, 15, 60)] },
  { name: 'Full Body A', ex: [T('Squat (Barbell)', 3, 5, 8, 180), T('Bench Press (Barbell)', 3, 5, 8, 180), T('Bent Over Row (Barbell)', 3, 8, 10), T('Lateral Raise (Dumbbell)', 2, 12, 15, 60), T('Plank', 3, 30, 60, 60)] },
  { name: 'Full Body B', ex: [T('Deadlift (Barbell)', 3, 3, 5, 180), T('Overhead Press (Barbell)', 3, 6, 8), T('Lat Pulldown (Cable)', 3, 8, 12), T('Bulgarian Split Squat', 2, 8, 12), T('Bicep Curl (Dumbbell)', 2, 10, 12, 60)] },
  { name: 'Strength 5×5', ex: [T('Squat (Barbell)', 5, 5, 5, 180), T('Bench Press (Barbell)', 5, 5, 5, 180), T('Bent Over Row (Barbell)', 5, 5, 5, 150)] },
];

export const MUSCLE_COLORS = {
  Chest: 'var(--p)', Back: 'var(--blue)', Shoulders: 'var(--c)', Biceps: 'var(--purple)', Triceps: 'var(--indigo)', Quads: 'var(--ok)',
  Hamstrings: 'var(--teal)', Glutes: 'var(--warn)', Calves: '#a2845e', Abs: 'var(--gold)', Traps: 'var(--water)', Forearms: '#8e8e93',
  'Full body': 'var(--danger)', Cardio: '#ff3b30', Other: 'var(--faint)',
};
export const muscleColor = m => MUSCLE_COLORS[m] || 'var(--faint)';
