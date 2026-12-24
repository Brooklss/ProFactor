// Strength training model: exercise library, history index, personal records,
// estimated 1RM and progressive-overload suggestions. Weights are stored in kg.
import { S, list, ver, put, setSingle, batch } from './store.js';
import { today, addDays, dayDiff, dstr, parseD, kgTo, r1, wUnit } from './util.js';
import { estimateMax, profileOf, weightFor, midReps, defaultRange, oneDumbbell, bodyShare } from './estimate.js';
import { setLoad, repsOf, partialsOnly, oldPartials, hardSets, freshSets, isPushed, suits, nextFinisher, setTargets } from './intensity.js';
import { blockWeek, ramp, FOCUS_MUSCLES } from './blocks.js';
import { artFor } from './art.js';
import { EXT_BASE, RAW_BASE, libPhoto, isLibPhoto, chosenPic, wordKey } from './pics.js';
import { aliasOf, sameSteps } from './aliases.js';
import { phaseOf } from './goals.js';
import { AREAS, SEVERITY, injuryName, riskOf, lightLoad, easeSteps, easeStage, weeksInRow, weekPaused } from './injury.js';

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

// The matching entry in the public-domain Free Exercise DB (github.com/yuhonas/free-exercise-db), loaded on demand:
// its photos and how-to steps. Where the steps fit but the photo is missing or wrong, js/pics.js picks another picture.
const IMG = {
  'Bench Press (Barbell)': 'Barbell_Bench_Press_-_Medium_Grip', 'Incline Bench Press (Barbell)': 'Barbell_Incline_Bench_Press_-_Medium_Grip',
  'Decline Bench Press (Barbell)': 'Decline_Barbell_Bench_Press', 'Bench Press (Dumbbell)': 'Dumbbell_Bench_Press', 'Incline Bench Press (Dumbbell)': 'Incline_Dumbbell_Press',
  'Bench Press (Smith Machine)': 'Smith_Machine_Bench_Press', 'Chest Press (Machine)': 'Leverage_Chest_Press', 'Chest Fly (Dumbbell)': 'Dumbbell_Flyes', 'Cable Fly': 'Cable_Crossover',
  'Pec Deck (Machine)': 'Butterfly', 'Push Up': 'Pushups', 'Chest Dip': 'Dips_-_Chest_Version', 'Deadlift (Barbell)': 'Barbell_Deadlift', 'Romanian Deadlift (Barbell)': 'Romanian_Deadlift',
  'Romanian Deadlift (Dumbbell)': 'Stiff-Legged_Dumbbell_Deadlift', 'Bent Over Row (Barbell)': 'Bent_Over_Barbell_Row', 'Pendlay Row (Barbell)': 'Bent_Over_Barbell_Row',
  'Dumbbell Row': 'One-Arm_Dumbbell_Row', 'Seated Cable Row': 'Seated_Cable_Rows', 'T-Bar Row': 'T-Bar_Row_with_Handle', 'Chest Supported Row (Machine)': 'Leverage_Iso_Row',
  'Lat Pulldown (Cable)': 'Wide-Grip_Lat_Pulldown', 'Close Grip Lat Pulldown': 'Close-Grip_Front_Lat_Pulldown', 'Pull Up': 'Pullups', 'Chin Up': 'Chin-Up',
  'Straight Arm Pulldown': 'Straight-Arm_Pulldown', 'Back Extension': 'Hyperextensions_Back_Extensions',
  'Shrug (Barbell)': 'Barbell_Shrug', 'Shrug (Dumbbell)': 'Dumbbell_Shrug', 'Overhead Press (Barbell)': 'Standing_Military_Press', 'Seated Shoulder Press (Dumbbell)': 'Seated_Dumbbell_Press',
  'Shoulder Press (Machine)': 'Machine_Shoulder_Military_Press', 'Arnold Press (Dumbbell)': 'Arnold_Dumbbell_Press', 'Lateral Raise (Dumbbell)': 'Side_Lateral_Raise',
  'Lateral Raise (Cable)': 'Standing_Low-Pulley_Deltoid_Raise', 'Front Raise (Dumbbell)': 'Front_Dumbbell_Raise',
  'Rear Delt Fly (Dumbbell)': 'Seated_Bent-Over_Rear_Delt_Raise', 'Reverse Fly (Machine)': 'Reverse_Machine_Flyes', 'Face Pull (Cable)': 'Face_Pull', 'Upright Row (Barbell)': 'Upright_Barbell_Row',
  'Bicep Curl (Barbell)': 'Barbell_Curl', 'Bicep Curl (Dumbbell)': 'Dumbbell_Bicep_Curl', 'EZ Bar Curl': 'EZ-Bar_Curl', 'Hammer Curl (Dumbbell)': 'Hammer_Curls',
  'Preacher Curl (Machine)': 'Machine_Preacher_Curls', 'Preacher Curl (EZ Bar)': 'Preacher_Curl', 'Incline Curl (Dumbbell)': 'Incline_Dumbbell_Curl', 'Bicep Curl (Cable)': 'Standing_Biceps_Cable_Curl',
  'Concentration Curl': 'Concentration_Curls', 'Triceps Pushdown (Cable)': 'Triceps_Pushdown', 'Triceps Rope Pushdown': 'Triceps_Pushdown_-_Rope_Attachment',
  'Overhead Triceps Extension (Cable)': 'Cable_Rope_Overhead_Triceps_Extension', 'Overhead Triceps Extension (Dumbbell)': 'Standing_Dumbbell_Triceps_Extension',
  'Skullcrusher (EZ Bar)': 'EZ-Bar_Skullcrusher', 'Close Grip Bench Press': 'Close-Grip_Barbell_Bench_Press', 'Triceps Dip': 'Dips_-_Triceps_Version', 'Triceps Kickback (Dumbbell)': 'Tricep_Dumbbell_Kickback',
  'Squat (Barbell)': 'Barbell_Squat', 'Front Squat (Barbell)': 'Front_Barbell_Squat', 'Goblet Squat': 'Goblet_Squat', 'Hack Squat (Machine)': 'Hack_Squat', 'Leg Press (Machine)': 'Leg_Press',
  'Bulgarian Split Squat': 'Split_Squat_with_Dumbbells', 'Lunge (Dumbbell)': 'Dumbbell_Lunges', 'Walking Lunge': 'Bodyweight_Walking_Lunge', 'Leg Extension (Machine)': 'Leg_Extensions',
  'Smith Machine Squat': 'Smith_Machine_Squat', 'Lying Leg Curl (Machine)': 'Lying_Leg_Curls', 'Seated Leg Curl (Machine)': 'Seated_Leg_Curl', 'Good Morning (Barbell)': 'Good_Morning',
  'Hip Thrust (Barbell)': 'Barbell_Hip_Thrust', 'Hip Thrust (Machine)': 'Barbell_Hip_Thrust', 'Glute Bridge': 'Butt_Lift_Bridge', 'Cable Kickback': 'One-Legged_Cable_Kickback',
  'Hip Abduction (Machine)': 'Thigh_Abductor', 'Hip Adduction (Machine)': 'Thigh_Adductor', 'Sumo Deadlift (Barbell)': 'Sumo_Deadlift', 'Standing Calf Raise (Machine)': 'Standing_Calf_Raises',
  'Seated Calf Raise (Machine)': 'Seated_Calf_Raise', 'Calf Press (Leg Press)': 'Calf_Press_On_The_Leg_Press_Machine', 'Crunch': 'Crunches', 'Cable Crunch': 'Cable_Crunch',
  'Hanging Leg Raise': 'Hanging_Leg_Raise', 'Ab Wheel Rollout': 'Ab_Roller', 'Russian Twist': 'Russian_Twist', 'Plank': 'Plank', 'Side Plank': 'Side_Bridge', 'Farmers Walk': 'Farmers_Walk',
  'Wrist Curl (Dumbbell)': 'Seated_Dumbbell_Palms-Up_Wrist_Curl', 'Kettlebell Swing': 'One-Arm_Kettlebell_Swings', 'Clean and Press': 'Clean_and_Press', 'Power Clean': 'Power_Clean',
  'Burpee': 'Burpees', 'Treadmill Run': 'Running_Treadmill', 'Rowing Machine': 'Rowing_Stationary', 'Stationary Bike': 'Bicycling_Stationary',
  'Stair Climber': 'Stairmaster', 'Jump Rope': 'Rope_Jumping',
  'Zercher Squat': 'Zercher_Squats', 'Box Squat (Barbell)': 'Box_Squat', 'Pause Squat (Barbell)': 'Barbell_Full_Squat', 'Overhead Squat': 'Overhead_Squat', 'Sissy Squat': 'Weighted_Sissy_Squat',
  'Pistol Squat': 'Kettlebell_Pistol_Squat', 'Step Up (Dumbbell)': 'Dumbbell_Step_Ups', 'Nordic Hamstring Curl': 'Natural_Glute_Ham_Raise', 'Glute Ham Raise': 'Glute_Ham_Raise',
  'Single Leg RDL (Dumbbell)': 'Kettlebell_One-Legged_Deadlift', 'Stiff Leg Deadlift (Barbell)': 'Stiff-Legged_Barbell_Deadlift', 'Deficit Deadlift': 'Deficit_Deadlift', 'Rack Pull': 'Rack_Pulls',
  'Trap Bar Deadlift': 'Trap_Bar_Deadlift', 'Snatch Grip Deadlift': 'Snatch_Deadlift', 'Reverse Hyperextension': 'Reverse_Hyperextension', 'Cable Pull Through': 'Pull_Through',
  'Meadows Row': 'One-Arm_Long_Bar_Row', 'Seal Row': 'Lying_Cambered_Barbell_Row', 'Kroc Row': 'One-Arm_Dumbbell_Row', 'Inverted Row': 'Inverted_Row', 'Pullover (Dumbbell)': 'Straight-Arm_Dumbbell_Pullover',
  'Muscle Up': 'Muscle_Up', 'Weighted Pull Up': 'Weighted_Pull_Ups', 'Rope Climb': 'Rope_Climb', 'Push Press': 'Push_Press',
  'Handstand Push Up': 'Handstand_Push-Ups', 'Cuban Press': 'Cuban_Press', 'Band Pull Apart': 'Band_Pull_Apart', 'External Rotation (Cable)': 'External_Rotation_with_Cable',
  'Spider Curl': 'Spider_Curl', 'Drag Curl': 'Drag_Curl', 'Zottman Curl': 'Zottman_Curl', 'Reverse Curl (Barbell)': 'Reverse_Barbell_Curl', 'JM Press': 'JM_Press', 'Tate Press': 'Tate_Press',
  'Ring Dip': 'Ring_Dips', 'Diamond Push Up': 'Push-Ups_-_Close_Triceps_Position', 'Floor Press (Barbell)': 'Floor_Press', 'Svend Press': 'Svend_Press', 'Spoto Press': 'Barbell_Bench_Press_-_Medium_Grip',
  'Wrist Roller': 'Wrist_Roller', 'Plate Pinch': 'Plate_Pinch', 'Donkey Calf Raise': 'Donkey_Calf_Raises', 'Pallof Press': 'Pallof_Press', 'Dead Bug': 'Dead_Bug',
  'Cable Woodchop': 'Standing_Cable_Wood_Chop', 'Neck Curl (Plate)': 'Lying_Face_Up_Plate_Neck_Resistance', 'Turkish Get Up': 'Kettlebell_Turkish_Get-Up_Squat_style',
  'Snatch (Barbell)': 'Snatch', 'Clean and Jerk': 'Clean_and_Jerk', 'Hang Clean': 'Hang_Clean', 'Box Jump': 'Front_Box_Jump', 'Medicine Ball Slam': 'Overhead_Slam',
  'Sled Push': 'Sled_Push', 'Yoke Walk': 'Yoke_Walk', 'Atlas Stone': 'Atlas_Stones', 'Tire Flip': 'Tire_Flip', 'Battle Ropes': 'Battling_Ropes', 'Assault Bike': 'Fan_Bike',
  'Elliptical': 'Elliptical_Trainer', 'Landmine Press': 'Landmine_Linear_Jammer',
};
const MUSCLE_MAP = { abdominals: 'Abs', hamstrings: 'Hamstrings', adductors: 'Quads', abductors: 'Glutes', quadriceps: 'Quads', biceps: 'Biceps', shoulders: 'Shoulders', chest: 'Chest',
  'middle back': 'Back', lats: 'Back', 'lower back': 'Back', calves: 'Calves', glutes: 'Glutes', triceps: 'Triceps', traps: 'Traps', forearms: 'Forearms', neck: 'Traps' };
const EQUIP_MAP = { barbell: 'Barbell', 'e-z curl bar': 'Barbell', dumbbell: 'Dumbbell', machine: 'Machine', cable: 'Cable', 'body only': 'Bodyweight', kettlebells: 'Kettlebell', bands: 'Band' };
let EXT = null, extById = new Map(), extLoading = null, extVer = 0;
const imgIdFor = new Map(Object.entries(IMG).map(([k, v]) => [k.toLowerCase(), v]));
const imgIdByWords = new Map(Object.entries(IMG).map(([k, v]) => [wordKey(k), v]));
let extByWords = new Map();
const usedIds = new Set(Object.values(IMG));
/** Loads the big exercise library (880 exercises with photos and how-to steps). Cached for offline use. */
export function loadExtLibrary() {
  if (EXT || extLoading) return extLoading || Promise.resolve(EXT);
  extLoading = (async () => {
    let res = null;
    for (const base of [EXT_BASE, RAW_BASE]) { // two hosts: either one can be down
      try { res = await fetch(base + 'dist/exercises.json'); } catch { }
      if (res?.ok) break;
    }
    if (!res?.ok) { extLoading = null; return null; }
    const arr = await res.json();
    EXT = arr.map(e => {
      const cat = e.category;
      const muscle = cat === 'cardio' ? 'Cardio' : MUSCLE_MAP[e.primaryMuscles?.[0]] || 'Full body';
      const equip = EQUIP_MAP[e.equipment] || 'Other';
      const type = cat === 'cardio' ? 'car' : cat === 'stretching' ? 'dur' : (equip === 'Bodyweight' || (!e.equipment && cat === 'plyometrics')) ? 'bw' : 'wr';
      return { name: e.name.replace(/\s+/g, ' ').trim(), muscle, equip, type, ext: true, xid: e.id, cat, level: e.level, steps: e.instructions || [],
        prim: e.primaryMuscles || [], sec: e.secondaryMuscles || [], imgs: (e.images || []).map((_, i) => libPhoto(e.id, i)) };
    });
    extById = new Map(EXT.map(e => [e.xid, e]));
    extByWords = new Map(EXT.map(e => [wordKey(e.name), e]));
    extVer++; memo = null;
    window.dispatchEvent(new Event('pf:render'));
    return EXT;
  })();
  return extLoading;
}
export const extLoaded = () => !!EXT;
export const photoKey = name => norm(name).slice(0, 80);
/** A photo the user picked for this exercise (synced), or null. */
export function customPhoto(name) { const r = S().exphotos?.[photoKey(name)]; return r && !r.del && (r.img || r.url || r.imgs?.length) ? r : null; }
/** The picture of an exercise: { kind: 'own' | 'photo' | 'art', thumb, imgs } (start to end position), or null.
 *  Your own photo, then the one chosen in pics.js, then the library's, then a drawing. A name it doesn't know may be another name for one it does (aliases.js). */
export function exPic(name) {
  const own = picOf(name);
  if (own) return own;
  const a = aliasOf(name), p = a && (a.to ? picOf(a.to) : { ...a, kind: 'photo' });
  return p ? { ...p, note: a.note || p.note } : null;
}
function picOf(name) {
  const c = customPhoto(name);
  if (c) { const imgs = c.imgs?.length ? c.imgs : [c.img || c.url]; return { kind: isLibPhoto(imgs[0]) ? 'photo' : 'own', thumb: imgs[0], imgs }; }
  const a = artFor(name), art = a && { kind: 'art', ...a }, pick = chosenPic(name);
  if (pick?.draw && art) return art;
  if (pick?.imgs) return { kind: 'photo', art, ...pick };
  const known = exerciseMap().get(norm(name));
  const e = known?.ext ? known : null, id = imgIdFor.get(norm(name)) || (e ? null : imgIdByWords.get(wordKey(name)));
  const imgs = e ? e.imgs : id ? [libPhoto(id, 0), libPhoto(id, 1)] : extByWords.get(wordKey(name))?.imgs || [];
  return imgs.length ? { kind: 'photo', art, thumb: imgs[0], imgs } : art;
}
/** How-to details (steps, muscles, level) once the library has loaded. */
export function exGuide(name) {
  const idOf = n => exerciseMap().get(norm(n))?.xid || imgIdFor.get(norm(n)), a = aliasOf(name), id = idOf(name) || (a?.to && sameSteps(a) && idOf(a.to));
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
/** Working sets with full reps: the ones that count for records and strength. */
export const isFull = s => s.t !== 'w' && !partialsOnly(s);
const fullVol = s => (s.w > 0 && s.r > 0 ? s.w * s.r : 0);
export const setVol = setLoad;
/** The set to show for an exercise: its best full set by estimated max, or a set of only partials when there was nothing else. */
export function bestSetOf(sets) {
  const work = sets.filter(isFull), from = work.length ? work : sets.filter(isWork);
  return from.reduce((b, s) => (e1rm(s.w, s.r) > e1rm(b?.w, b?.r) ? s : b), from[0]);
}
export function exVolume(ex) { return ex.sets.filter(isWork).reduce((a, s) => a + setVol(s), 0); }
export function liftVolume(l) { return (l.ex || []).reduce((a, e) => a + exVolume(e), 0); }
export function liftSets(l) { return (l.ex || []).reduce((a, e) => a + e.sets.filter(isWork).length, 0); }
export function liftReps(l) { return Math.round((l.ex || []).reduce((a, e) => a + e.sets.filter(isWork).reduce((b, s) => b + repsOf(s), 0), 0)); }
export const liftMinutes = l => l.end && l.start && l.end - l.start >= 60000 ? Math.round((l.end - l.start) / 60000) : (l.min || 0);

// ---------- one kind of partials ----------
const hasOldPartials = l => (l?.ex || []).some(e => e.sets.some(s => s.t === 'l'));
const withOnePartials = l => ({ ...l, ex: l.ex.map(e => ({ ...e, sets: e.sets.map(oldPartials) })) });
/** Rewrites sets saved as "lengthened partials", from before there was one kind. Runs at the start and whenever such a workout turns up (another phone, a backup). */
export function fixOldPartials() {
  batch(() => {
    for (const l of list('lifts')) if (hasOldPartials(l)) put('lifts', l.id, withOnePartials(l));
    if (hasOldPartials(S().liveLift)) setSingle('liveLift', withOnePartials(S().liveLift));
  });
}

// ---------- history index (memoized per state version) ----------
let idx = null, idxVer = -1;
export function index() {
  if (idx && idxVer === ver()) return idx;
  let old = false;
  const lifts = list('lifts').map(l => { if (!hasOldPartials(l)) return l; old = true; return withOnePartials(l); }).sort((a, b) => (a.start || 0) - (b.start || 0) || (a.date < b.date ? -1 : 1));
  const byEx = new Map();
  const prs = new Map(); // liftId -> [{ex, kind, value}]
  const setPR = new Map(); // 'liftId|exIndex|setIndex' -> ['1RM', 'Weight', ...]
  for (const l of lifts) {
    const found = [];
    for (const [ei, e] of (l.ex || []).entries()) {
      const key = norm(e.n);
      const work = e.sets.filter(s => isFull(s) && (s.w > 0 || s.r > 0 || s.sec > 0)), lp = e.sets.filter(s => isWork(s) && partialsOnly(s));
      if (!work.length && !lp.length) continue;
      let best = 0, top = 0, bestSet = null, maxReps = 0, bestSetVol = 0, maxSec = 0;
      for (const s of work) {
        const v = e1rm(s.w, s.r);
        if (v > best) { best = v; bestSet = s; }
        if ((s.w || 0) > top) top = s.w;
        if ((s.r || 0) > maxReps) maxReps = s.r;
        if (fullVol(s) > bestSetVol) bestSetVol = fullVol(s);
        if ((s.sec || 0) > maxSec) maxSec = s.sec;
      }
      const h = { liftId: l.id, ei, date: l.date, start: l.start || 0, title: l.title, sets: e.sets, work, lp, best, top, bestSet, maxReps, bestSetVol, maxSec, pain: e.pain, light: e.light, vol: exVolume(e), reps: work.concat(lp).reduce((a, s) => a + repsOf(s), 0) };
      const prev = byEx.get(key);
      if (prev?.some(x => x.work.length)) {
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
        if (bestSetVol > rec.bestSetVol + 0.01) mark(work.find(st => fullVol(st) === bestSetVol), 'Volume');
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
  if (old) setTimeout(fixOldPartials, 0);
  return idx;
}
export const history = name => index().byEx.get(norm(name)) || [];
export const prsFor = liftId => index().prs.get(liftId) || [];
/** Which records a logged set broke (empty if none): e.g. ['1RM', 'Weight']. */
export const setPRs = (liftId, ei, si) => index().setPR.get(`${liftId}|${ei}|${si}`) || [];
/** The latest session with full-range sets in it. */
export const lastFull = (name, beforeStart = Infinity) => { const h = history(name).filter(x => x.start < beforeStart && x.work.length); return h[h.length - 1] || null; };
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

/** Routine rep range for an exercise (the routine edited last wins), or null. */
export function routineRange(name) {
  const k = norm(name);
  const hits = list('routines').sort((a, b) => (b.u || 0) - (a.u || 0)).flatMap(r => (r.ex || []).filter(e => norm(e.n) === k && e.lo > 0 && e.hi >= e.lo));
  return hits[0] ? { lo: hits[0].lo, hi: hits[0].hi } : null;
}
const bodyKg = () => { const w = list('weights').filter(x => x.kg > 0).sort((a, b) => (a.date < b.date ? 1 : -1))[0]; return w?.kg || S().profile?.weightKg || 0; };
/** Recent best estimated max for everything done before a moment, for estimating new exercises. */
function doneLifts(beforeStart) {
  const out = [], bw = bodyKg(), now = beforeStart === Infinity ? Date.now() : beforeStart;
  for (const h of index().byEx.values()) {
    const past = h.filter(x => x.start < beforeStart && !x.light && x.work.length); // sessions held back by an injury say nothing about strength
    const last = past[past.length - 1];
    if (!last) continue;
    const info = exInfo(h.name), share = info.type === 'bw' ? bodyShare(h.name) : 0;
    if (info.type !== 'wr' && !(share && bw)) continue;
    // body-weight sets count as body weight plus any added load; very long sets say little about strength
    const max = x => share ? Math.max(0, ...x.work.filter(s => s.r > 0 && s.r <= 20).map(s => e1rm(share * bw + (s.w || 0), s.r))) : x.best;
    const recent = past.filter((x, i) => i >= past.length - 3 || last.start - x.start < 60 * 864e5);
    out.push({ name: h.name, equip: info.equip, muscle: info.muscle, best: Math.max(...recent.map(max)), days: Math.max(0, (now - last.start) / 864e5) });
  }
  return out;
}
const assisted = name => /\bassist/i.test(name); // the logged weight is help, so less is harder
const andList = a => a.length < 2 ? a[0] : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`;
const stepDown = (kg, step) => Math.max(step, Math.floor(kg / step + 0.35) * step);

/** First time on an exercise: a starting weight from related lifts, corrected by the sets done so far today. */
function firstTime(name, target, beforeStart, todaySets) {
  const info = exInfo(name), u = S().profile?.units || 'imperial';
  if (info.type === 'dur') return { kind: 'new', msg: 'First time: hold until your form starts to slip, then log the seconds.' };
  if (info.type === 'car') return { kind: 'new', msg: 'First time: go at a pace you could hold the whole way.' };
  const fam = profileOf(info)?.f;
  const range = target?.lo ? { lo: target.lo, hi: target.hi } : defaultRange(fam);
  const r = midReps(range), step = stepKg(info.equip, u);
  if (assisted(name)) return { kind: 'new', r, range, msg: `First time: set enough help for ${r} clean reps with 1–3 left. More weight on the stack means more help.` };
  const est = estimateMax(info, doneLifts(beforeStart));
  const from = est && andList(est.from.slice(0, 2).map(n => n.replace(/ \((Barbell|Cable|Machine)\)$/, '')));
  if (info.type === 'bw') {
    const base = bodyShare(name) * bodyKg();
    if (!est || !base) return { kind: 'new', range, msg: 'First time: do clean reps and stop 1–2 before you would fail. That sets your starting point.' };
    const can = Math.floor(30 * (est.best / base - 1)) - 2;
    if (can < 1) return { kind: 'new', range, msg: `First time. Going by your ${from}, full reps may be too hard for now. Start with an assisted or band version.` };
    return { kind: 'new', r: Math.min(can, 20), range, from: est.from, msg: `First time. Estimated from your ${from}. Stop 1–2 reps before you would fail.` };
  }
  // a set already done today says more than any estimate
  const did = (todaySets || []).filter(s => (!s.t || s.t === 'n' || s.t === 'f') && s.done && s.w > 0 && s.r > 0);
  const set = did[did.length - 1];
  if (set) {
    if (set.r >= range.lo && set.r <= range.hi) return { kind: 'new', w: set.w, r: set.r, range, adj: true, msg: `Good starting weight. Stay here and stop 1–2 reps before you would fail.` };
    let w = stepDown(weightFor(set.w * (1 + (set.r + 1) / 30), r), step);
    const up = set.r > range.hi;
    w = up ? Math.max(set.w + step, Math.min(w, stepDown(set.w * 1.3, step))) : Math.max(Math.min(step, set.w), Math.min(set.w - step, w));
    return { kind: 'new', w, r, range, adj: true, msg: up ? `${set.r} reps was too light for ${range.lo}–${range.hi}. Go up for the next set.` : `${set.r} reps was too heavy for ${range.lo}–${range.hi}. Go down for the next set.` };
  }
  if (!est) return { kind: 'new', r, range, msg: `First time, and ${fam ? 'no related lifts logged yet' : 'none of your lifts compare well'}. Start light, then go up until ${r} reps leaves you 1–3 in the tank.` };
  const w = stepDown(weightFor(est.best, r), step);
  const each = info.equip === 'Dumbbell' && !oneDumbbell(name) ? ' Weight is for each hand.' : '';
  const bar = S().settings?.gym?.[u]?.bar ?? (u === 'metric' ? 20 : 45), barKg = u === 'metric' ? bar : bar * 0.45359237;
  const small = info.equip === 'Barbell' && w < barKg - 0.01 && !/ez|curl|skull/i.test(name) ? ' That is under an empty bar, so use a lighter bar or dumbbells.' : '';
  const rough = est.rel < 0.5 ? 'Rough guess' : 'Estimated';
  return { kind: 'new', w, r, range, from: est.from, msg: `First time. ${rough} from your ${from}, a little light on purpose. Aim to finish with about 2 reps left.${each}${small}` };
}

/**
 * What to do next on an exercise, aimed at muscle growth:
 *  - reps first, then weight, inside a rep range (both ways of progressing grow muscle: Plotkin 2022, PMID 36199287)
 *  - moderate reps by default; any load grows muscle about equally when sets are hard (Schoenfeld 2017, PMID 28834797)
 *  - finish close to failure, which matters for size more than for strength (Robinson 2024, PMID 38970765)
 *  - when stuck, check weekly sets first: 10 or more per muscle grows more (ACSM 2026, PMID 41843416)
 * target: { lo, hi } rep range; null uses the routine's range, then the recent reps.
 * todaySets: sets already done in the running workout (only used the first time on an exercise).
 * asIs: ignore injuries (the user chose to train it normally).
 * Returns { kind: 'add'|'reps'|'sets'|'hold'|'same'|'new'|'deload', w, r, range, msg } with w in kg ('same': matching last time is the goal).
 * w and r are the summary, going by the set with the fewest reps. What each set should aim for comes from targetsFor().
 * With an injury: 'light' (it hurts), 'near' (it works the sore area another way) or 'ease' (building back up).
 */
export function suggest(name, target, beforeStart = Infinity, todaySets = null, { asIs = false } = {}) {
  if (asIs) return nextStep(name, target, beforeStart, todaySets);
  const info = exInfo(name), active = activeInjuries();
  const risk = active.length ? riskOf(info, active) : null;
  const ease = easeFor(name, beforeStart);
  if (risk?.level === 'avoid') {
    const sg = whileHurt(name, info, risk.inj, beforeStart), w = ease && sg.w && easingIn(name, info, ease, target).w;
    return w && w < sg.w ? { ...sg, w } : sg; // hurt again while building back up: the lower weight counts
  }
  if (ease) return easingIn(name, info, ease, target);
  const sg = nextStep(name, target, beforeStart, todaySets);
  const last = risk && lastFull(name, beforeStart);
  if (!sg || !last || sg.kind === 'new') return sg;
  // trains the sore area without the movements that hurt: no pushing up, no "you're stuck"
  const step = stepKg(info.equip, S().profile?.units || 'imperial'), sore = last.pain >= 4 && last.top > step && !assisted(name);
  const w = !(last.top > 0) ? null : assisted(name) ? Math.min(...last.work.map(s => s.w || 0)) : sore ? Math.min(last.top - step, stepDown(last.top * (last.pain >= 6 ? 0.7 : 0.85), step)) : last.top;
  const reps = last.work.filter(s => s.r > 0 && (s.w || 0) === last.top).map(s => s.r);
  return { kind: 'near', up: 0, w, r: reps.length ? Math.min(...reps) : sg.r, range: sg.range, msg: sore ? `Pain was ${last.pain} out of 10 last time, so go lighter. Stop if it hurts.` : `This also works your sore ${injuryName(risk.inj)}. Keep it the same as last time, and stop if it hurts.` };
}
/** A target for each of these sets: that same set last time, plus what the advice adds. See setTargets() in intensity.js. */
export function targetsFor(name, sg, sets, beforeStart = Infinity) {
  if (!sg) return sets.map(() => null);
  const u = U();
  return setTargets(sets, lastFull(name, beforeStart)?.sets || [], sg, { step: stepKg(exInfo(name).equip, u), round: kg => roundLoad(kg, u), help: assisted(name) });
}
/** The usual advice, with no injury in the way. */
function nextStep(name, target, beforeStart, todaySets) {
  const u = S().profile?.units || 'imperial';
  const all = history(name).filter(x => x.start < beforeStart), hist = all.filter(x => x.work.length);
  const last = hist[hist.length - 1];
  if (!target?.lo) target = routineRange(name);
  if (!last) {
    const sg = firstTime(name, target, beforeStart, todaySets), lp = all.length && !sg.adj && all[all.length - 1].lp;
    return lp ? { ...sg, w: Math.max(...lp.map(s => s.w || 0)) || null, r: sg.range?.lo || sg.r, msg: 'Last time was only partials. Do full reps first, then add partials when those run out.' } : sg;
  }
  const info = exInfo(name), blk = blockOn(beforeStart), focus = !!blk?.b.focus.includes(info.muscle);
  const work = last.work.filter(s => s.r > 0);
  if (!work.length) return null;
  if (info.type === 'bw' && !work.some(s => s.w > 0)) {
    const best = Math.max(...work.map(s => s.r));
    if (best >= 20) return { kind: 'reps', up: 1, r: best + 1, msg: `${best} reps is a lot. Add weight or pick a harder version so sets get tough within 6–20 reps.` };
    return { kind: 'reps', up: 1, r: best + 1, msg: 'Beat last time by a rep on each set, stopping 1–2 before you would fail.' };
  }
  const topW = Math.max(...work.map(s => s.w || 0));
  // sets done after going past failure are tired ones: they don't decide whether you're ready for more weight
  const fresh = freshSets(last.sets).filter(s => s.r > 0 && (s.w || 0) === topW);
  const topSets = fresh.length ? fresh : work.filter(s => (s.w || 0) === topW);
  const lastReps = topSets.map(s => s.r), minR = Math.min(...lastReps);
  const range = target?.lo ? { lo: target.lo, hi: target.hi } : inferRange(lastReps);
  const step = stepKg(info.equip, u);
  if (assisted(name)) {
    const help = Math.min(...work.map(s => s.w || 0)), low = Math.min(...work.filter(s => (s.w || 0) === help).map(s => s.r));
    if (help > 0 && low >= range.hi) return { kind: 'add', goal: range.hi, w: Math.max(0, roundLoad(help - step, u)), r: range.lo, range, msg: `You hit ${range.hi}+ reps on every set. Take some help off and aim for ${range.lo}–${range.hi} reps.` };
    return { kind: 'reps', up: 1, goal: range.hi, w: help, r: Math.min(range.hi, low + 1), range, msg: `Same help, one more rep on each set. Once they all reach ${range.hi}, take some help off.` };
  }
  // no range set and the last sets were very heavy: lighter and longer sets build more muscle for the same effort
  if (!target?.lo && topW > 0 && Math.max(...lastReps) < 5 && !['w531', 'lin5'].includes(S().liftProgram?.key)) {
    const w = stepDown(weightFor(last.best, 8, 1), step);
    if (w < topW) return { kind: 'hold', w, r: 8, range, msg: `Sets of ${Math.max(...lastReps)} mostly train strength. For muscle growth, go lighter and do ${range.lo}–${range.hi} hard reps.` };
  }
  // the last week of a specialization block is an easy one for the muscle that got the extra work
  if (focus && blk.easy && topW > 0) return { kind: 'deload', w: roundLoad(topW * 0.9, u), r: range.lo, range, msg: `Easy week to finish your ${info.muscle.toLowerCase()} block: 10% lighter, half the sets, and stop well short of failure.` };
  // a small weight makes the next step a big jump, so earn it with extra reps first
  const next = roundLoad(topW + step, u), jump = topW > 0 ? next / topW - 1 : 0;
  const need = jump >= 0.15 ? Math.ceil(30 * ((next / topW) * (1 + range.lo / 30) - 1)) : 0;
  const goal = range.hi > range.lo ? Math.max(range.hi, Math.min(20, need)) : range.hi;
  // plateau check: no e1RM progress in the last 4 sessions
  // (sessions held back by an injury, or while easing back in, don't count as being stuck)
  const quiet = injuries().filter(i => i.end && riskOf(info, [i])?.level === 'avoid').map(i => addDays(i.end, easeSteps(dayDiff(i.start, i.end), i.sev).length * 7)).sort().pop() || '';
  const recent = hist.filter(h => h.date > quiet).slice(-4);
  const stalled = recent.length >= 4 && Math.max(...recent.slice(1).map(h => h.best)) <= recent[0].best * 1.005;
  if (minR >= goal) {
    return { kind: 'add', goal, w: next, r: range.lo, range, msg: `You hit ${goal}+ reps on every set. Add weight and aim for ${range.lo === range.hi ? range.lo : `${range.lo}–${range.hi}`} reps.` };
  }
  const rpes = topSets.map(s => +s.rpe).filter(x => x > 0);
  const failed = topSets.some(s => s.t === 'f' || isPushed(last.sets, last.sets.indexOf(s)));
  const easy = !failed && rpes.length > 0 && rpes.reduce((a, b) => a + b, 0) / rpes.length <= 7;
  if (stalled && !easy) {
    // holding strength is the win while another muscle gets the work, or while you're losing weight
    if (blk && !focus) return { kind: 'same', up: 0, goal, w: topW, r: minR, range, msg: `Your ${blk.b.focus.join(' and ').toLowerCase()} come${blk.b.focus.length > 1 || /s$/.test(blk.b.focus[0]) ? '' : 's'} first right now. Matching last time is enough here.` };
    if (S().plan?.goal === 'lose' && !focus) {
      const drop = Math.round((1 - last.best / recent[0].best) * 100);
      return { kind: 'same', up: drop >= 5 ? 0 : 1, goal, w: topW, r: drop >= 5 ? minR : Math.min(goal, minR + 1), range, msg: drop >= 5 ? `Down about ${drop}% in 4 sessions while you’re losing weight. Keep the weight heavy and do one set less. If other lifts drop too, slow the cut.` : 'Holding this while you lose weight is a good sign you’re keeping muscle. Keep it heavy, and don’t add sets.' };
    }
    const n = weeklySets(info.muscle);
    if (n < 10 && focus) return { kind: 'reps', up: 1, goal, w: topW, r: Math.min(goal, minR + 1), range, msg: `Your ${info.muscle.toLowerCase()} block is adding the sets. Keep this weight and chase one more rep on each set.` };
    if (n < 10 && work.length < 5) return { kind: 'sets', up: 1, goal, w: topW, r: Math.min(goal, minR + 1), range, msg: `No progress in 4 sessions, and ${info.muscle.toLowerCase()} gets about ${n} set${n === 1 ? '' : 's'} a week. Add a set here: 10 or more a week grows more muscle.` };
    return { kind: 'deload', w: roundLoad(topW * 0.9, u), r: range.hi, range, msg: 'No progress in 4 sessions. Go 10% lighter for higher reps this week, then build back up.' };
  }
  const up = easy ? 2 : 1, r = Math.min(goal, minR + up);
  const tail = target?.hi <= 5 && target.lo < target.hi ? ` ${range.lo}–${range.hi} reps is mostly for strength. For muscle, set this to 6–10 in your routine.` : '';
  const msg = easy ? `Same weight, but you had 3 or more reps left last time. Go closer to failure, with 1–2 left.`
    : goal > range.hi ? `Same weight, more reps. The next step up is a big jump (+${Math.round(jump * 100)}%), so build to ${goal} reps first.`
      : `One more rep than last time on each set. Once they all reach ${goal}, add weight. Finish with 1–2 reps left.`;
  return { kind: 'reps', up, goal, w: topW, r, range, msg: msg + tail };
}

// ---------- drop sets and partials (the model is in intensity.js) ----------
/** Suggestions for going past failure can be turned off in the gym settings. */
export const pushOn = () => S().settings?.gym?.push !== false;
/**
 * What to do past failure on the last set of an exercise, or null: { kind: 'drop' | 'partials' | 'less', w, r, p, msg }.
 * sg: what suggest() said. lastOfMuscle: this is the last lift for its muscle in the workout, the place to start something new.
 */
export function finisher(name, sg, { beforeStart = Infinity, lastOfMuscle = true } = {}) {
  if (!pushOn() || !sg || ['new', 'light', 'near', 'ease', 'stop', 'deload'].includes(sg.kind)) return null;
  const info = exInfo(name), hist = history(name).filter(x => x.start < beforeStart && x.work.length), last = hist[hist.length - 1];
  if (!last || (info.type !== 'wr' && info.type !== 'bw')) return null;
  const blk = blockOn(beforeStart), losing = S().plan?.goal === 'lose', focus = blk && !blk.easy && blk.b.focus.includes(info.muscle);
  if (blk && !focus) return null; // the muscles being held don't need pushing, and neither does the easy week
  // while cutting, keep what already works but don't start anything that costs more recovery
  const why = losing || !lastOfMuscle ? null : focus && blk.week >= 2 ? 'focus' : sg.kind === 'sets' ? 'stuck' : null;
  const u = U(), top = sg.w ?? last.top;
  return nextFinisher({ fit: suits(info), last, prev: hist[hist.length - 2] || null, top, step: stepKg(info.equip, u), why, fmt: w => `${fmtLoad(w, u)} ${wUnit(u)}` });
}

// ---------- specialization blocks (the model is in blocks.js) ----------
export const blocks = () => list('blocks').filter(b => b.start && b.focus?.length).sort((a, b) => (a.start < b.start ? 1 : -1));
/** The block running at a moment: { b, week, easy, targets } or null. */
export function blockOn(at = Infinity) {
  const d = at === Infinity ? today() : dstr(new Date(at));
  for (const b of blocks()) {
    if (d < b.start || (b.end && d >= b.end)) continue;
    const w = blockWeek(dayDiff(b.start, d), b.weeks);
    if (!w.over) return { b, ...w, from: addDays(b.start, (w.week - 1) * 7), to: addDays(b.start, w.week * 7 - 1), targets: Object.fromEntries(b.focus.map(m => [m, ramp(b.base?.[m] || 0, b.weeks)[w.week - 1]])) };
  }
  return null;
}
/** A block whose weeks are up but whose results haven't been closed yet. */
export const blockToClose = () => { const b = blocks()[0]; return b && !b.end && blockWeek(dayDiff(b.start, today()), b.weeks).over ? b : null; };
/** Change in estimated max since a date (%), averaged over the lifts done both around then and lately. muscle: only its lifts. */
export function strengthSince(date, muscle = null) {
  const from = addDays(date, -28), upTo = addDays(date, 7), now = addDays(today(), -21), out = [];
  if (dayDiff(date, today()) < 14) return null;
  for (const h of index().byEx.values()) {
    const info = exInfo(h.name);
    if (info.type !== 'wr' || assisted(h.name) || (muscle && info.muscle !== muscle)) continue;
    const ok = h.filter(x => x.best > 0 && !x.light), a = ok.filter(x => x.date >= from && x.date <= upTo), b = ok.filter(x => x.date > upTo && x.date >= now).slice(-3);
    if (a.length && b.length) out.push({ n: h.name, pct: (Math.max(...b.map(x => x.best)) / Math.max(...a.map(x => x.best)) - 1) * 100, k: a.length + b.length });
  }
  if (!out.length) return null;
  const use = out.sort((x, y) => y.k - x.k).slice(0, 8);
  return { pct: Math.round(use.reduce((s, x) => s + x.pct, 0) / use.length * 10) / 10, lifts: use };
}
/** How strength has held since a cut began, for the goal types that should keep muscle. Null when not cutting or too early. */
export function cutCheck() {
  const p = S().plan;
  const s = p?.goal === 'lose' && p.phaseStart && phaseOf(p) ? strengthSince(p.phaseStart) : null;
  // a big jump on one small lift must not hide the others falling, so each lift adds 5% at most
  return s && { ...s, pct: Math.round(s.lifts.reduce((a, x) => a + Math.min(5, x.pct), 0) / s.lifts.length * 10) / 10 };
}
/** What the log says about each muscle: weekly hard sets, strength against the other lifts, and progress over 12 weeks. */
export function muscleStats() {
  const done = doneLifts(Infinity), out = {};
  for (const m of FOCUS_MUSCLES) {
    const other = done.filter(d => d.muscle !== m), ratios = [];
    for (const d of done) {
      if (d.muscle !== m || d.days > 42) continue;
      const est = estimateMax(d, other);
      if (est?.raw > 0 && est.rel >= 0.3) ratios.push({ v: d.best / est.raw, far: est.rel < 0.5 }); // chest against back is a loose comparison, so it needs a bigger gap
    }
    ratios.sort((a, b) => b.v - a.v); // go by the best lift, so one neglected exercise doesn't mark the whole muscle
    out[m] = { sets: weeklyHard(m), ratio: ratios[0]?.v ?? null, far: ratios[0]?.far, trend: strengthSince(addDays(today(), -84), m)?.pct ?? null };
  }
  return out;
}

// ---------- injuries (the model is in injury.js) ----------
/** Every injury marked by the user, newest first. No `end` means it still hurts. */
export const injuries = () => list('injuries').filter(i => AREAS[i.area] && i.start).sort((a, b) => (a.start < b.start ? 1 : -1));
export const activeInjuries = () => injuries().filter(i => !i.end);
/** Sessions before an injury and since. One on the day it started counts as before, unless it was already held back. */
function aroundInjury(name, inj, beforeStart) {
  const hist = history(name).filter(x => x.start < beforeStart);
  const isBefore = h => h.date < inj.start || (h.date === inj.start && h.pain == null && !h.light);
  return { before: hist.filter(isBefore), since: hist.filter(h => !isBefore(h)) };
}
/** A lift that hurts: a share of the usual weight, guided by the pain logged last time. */
function whileHurt(name, info, inj, beforeStart) {
  const u = S().profile?.units || 'imperial', step = stepKg(info.equip, u), area = injuryName(inj), share = SEVERITY[inj.sev]?.light || 0.5;
  const heal = `while your ${area} heals`, stop = 'Stop if pain goes above 3 out of 10.';
  if (info.type === 'dur' || info.type === 'car') return { kind: 'light', msg: `Go shorter and easier than usual ${heal}. ${stop}` };
  if (assisted(name)) return { kind: 'light', r: 12, msg: `Use more help than usual ${heal}. ${stop}` };
  const { before, since } = aroundInjury(name, inj, beforeStart);
  const b = before.filter(h => h.work.length).pop(), l = since.filter(h => h.work.length).pop(), range = { lo: 12, hi: 15 };
  if (info.type === 'bw' && !(b?.top > 0)) {
    const r = b?.maxReps ? Math.max(3, Math.round(b.maxReps * share)) : null;
    return { kind: 'light', r, range, msg: `${r ? `Fewer reps than your usual ${b.maxReps}` : 'Only a few easy reps'} ${heal}. ${stop}` };
  }
  const base = b?.top || firstTime(name, range, beforeStart, null).w;
  if (!(base > 0)) return { kind: 'light', r: 12, range, msg: `Start very light ${heal}. ${stop}` };
  const full = !!l && l.work.every(s => (s.w || 0) < l.top || s.r >= 12);
  let w = stepDown(lightLoad({ base, last: l && { w: l.top, pain: l.pain, full }, sev: inj.sev, step }), step);
  if (base > step) w = Math.min(w, base - step);
  if (l?.pain >= 4 && l.top > step) w = Math.min(w, l.top - step);
  const why = !l ? `About ${Math.round(w / base * 100)}% of ${b ? 'your usual' : 'an estimated'} ${fmtLoad(base, u)} ${wUnit(u)} ${heal}.`
    : l.pain >= 4 ? `Pain was ${l.pain} out of 10 last time, so go lighter today.`
      : w > l.top ? 'It felt fine last time, so take one small step up.' : `Same as last time ${heal}.`;
  return { kind: 'light', w, r: 12, range, msg: `${why} Slow, easy reps. ${stop}` };
}
/** A lift that hurt before and is being built back up, or null. */
export function easeFor(name, beforeStart = Infinity) {
  const healed = injuries().filter(i => i.end && !i.noEase);
  if (!healed.length) return null;
  const now = beforeStart === Infinity ? today() : dstr(new Date(beforeStart)), info = exInfo(name);
  for (const inj of healed) {
    const gone = dayDiff(inj.end, now);
    if (gone > 180 || riskOf(info, [inj])?.level !== 'avoid') continue;
    const { before, since } = aroundInjury(name, inj, beforeStart), base = before.filter(h => h.work.length).pop();
    if (!base || info.type === 'dur' || info.type === 'car' || assisted(name)) continue;
    const back = since.filter(h => h.date > inj.end || (h.date === inj.end && !h.light));
    const steps = easeSteps(dayDiff(inj.start, inj.end), inj.sev);
    const stage = easeStage(back.map(h => ({ day: dayDiff(inj.end, h.date), pain: h.pain })), gone);
    const val = h => (base.top > 0 ? h.top : h.maxReps);
    if (stage >= steps.length || back.some(h => val(h) >= val(base) * 0.95 && !(h.pain >= 4))) continue;
    return { name: base && history(name).name || name, inj, base, since, back, stage, steps, share: steps[stage] };
  }
  return null;
}
function easingIn(name, info, p, target) {
  const u = S().profile?.units || 'imperial', step = stepKg(info.equip, u), last = p.back[p.back.length - 1];
  const range = target?.lo ? { lo: target.lo, hi: target.hi } : routineRange(name) || inferRange(p.base.work.map(s => s.r || 0));
  const head = `Easing back in, step ${p.stage + 1} of ${p.steps.length}:`, tail = 'Keep pain at 3 or lower and it goes up in about a week.';
  if (!(p.base.top > 0)) {
    const r = Math.max(1, Math.round(p.base.maxReps * p.share));
    return { kind: 'ease', r, range, msg: `${head} about ${r} of the ${p.base.maxReps} reps you did before. ${tail}` };
  }
  const base = p.base.top, fine = Math.max(0, ...p.since.filter(h => !(h.pain >= 4)).map(h => h.top));
  let w = stepDown(Math.max(base * p.share, Math.min(fine, base * 0.95)), step);
  if (base > step) w = Math.min(w, base - step);
  if (last?.pain >= 4 && last.top > step) w = Math.min(w, last.top - step);
  return { kind: 'ease', w, r: range.hi, range, msg: `${head} about ${Math.round(w / base * 100)}% of the ${fmtLoad(base, u)} ${wUnit(u)} you did before. ${tail}` };
}
/** Lifts still being built back up after an injury (done in the 3 months before it). */
export function easingLifts() {
  if (!injuries().some(i => i.end && !i.noEase && dayDiff(i.end, today()) <= 84)) return [];
  const out = [], hurt = activeInjuries();
  for (const h of index().byEx.values()) { const p = easeFor(h.name); if (p && riskOf(exInfo(h.name), hurt)?.level !== 'avoid' && dayDiff(p.inj.end, today()) <= 84 && dayDiff(p.base.date, p.inj.start) <= 90) out.push(p); }
  return out;
}

/** Hard sets a week for a muscle, averaged over the last 4 weeks (fewer if you just started). */
export function weeklyHard(muscle) {
  const since = addDays(today(), -27), first = index().lifts[0]?.date;
  const weeks = first && first > since ? Math.max(1, (parseD(today()) - parseD(first)) / 864e5 / 7) : 4;
  return Math.round((setsByMuscle(since)[muscle] || 0) / weeks * 10) / 10;
}
const weeklySets = muscle => Math.round(weeklyHard(muscle));
/** Rep range when none is set: close to what you do, kept in the range that suits muscle growth. */
function inferRange(reps) {
  const r = Math.max(...reps);
  if (r <= 7) return { lo: 6, hi: 10 };
  if (r <= 12) return { lo: 8, hi: 12 };
  if (r <= 15) return { lo: 10, hi: 15 };
  return { lo: 12, hi: 20 };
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
/** Hard sets per muscle group since a date (up to another): a drop is half a set, partials after a set add a little. */
export function setsByMuscle(since, until = '9999') {
  const out = {};
  for (const l of index().lifts) {
    if (l.date < since || l.date > until) continue;
    for (const e of l.ex || []) {
      const m = exInfo(e.n).muscle;
      out[m] = Math.round(((out[m] || 0) + hardSets(e.sets)) * 10) / 10;
    }
  }
  return out;
}
export function liftDays(since) {
  const out = {};
  for (const l of index().lifts) if (!since || l.date >= since) out[l.date] = (out[l.date] || 0) + liftSets(l);
  return out;
}
/** Weeks in a row with a workout. A week with an injury in it can't break the run (it only counts if you trained). */
export function streakWeeks() {
  const have = new Set(index().lifts.map(l => weekStart(l.date))), inj = injuries(), t = today();
  return weeksInRow(have, weekStart(t), w => addDays(w, -7), w => inj.length > 0 && weekPaused(inj, w, addDays(w, 6), t));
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
export function setText(s, type = 'wr', units = U(), short = false) {
  const wu = units === 'metric' ? 'kg' : 'lb';
  if (type === 'dur') return `${s.w > 0 ? fmtLoad(s.w, units) + ' ' + wu + ' · ' : ''}${s.sec || 0}s`;
  if (type === 'car') return `${s.dist ? (units === 'metric' ? r1(s.dist / 1000) + ' km' : r1(s.dist / 1609.34) + ' mi') : ''}${s.sec ? ' · ' + Math.round(s.sec / 60) + ' min' : ''}`;
  const rpe = s.rpe ? ` @${s.rpe}` : '', more = s.p > 0 ? (short ? `+${s.p}` : ` + ${s.p} partial${s.p === 1 ? '' : 's'}`) : '', load = s.w > 0 ? `${fmtLoad(s.w, units)} ${wu} × ` : '';
  if (!short && partialsOnly(s)) return `${load}${s.p} partial${s.p === 1 ? '' : 's'}${rpe}`;
  return `${load}${s.r || 0}${load ? '' : ' reps'}${more}${rpe}`;
}

// ---------- starter routines ----------
const T = (n, sets, lo, hi, rest = 120) => ({ n, sets, lo, hi, rest });
export const TEMPLATES = [
  { name: 'Push', ex: [T('Bench Press (Barbell)', 3, 6, 10, 180), T('Seated Shoulder Press (Dumbbell)', 3, 8, 10), T('Incline Bench Press (Dumbbell)', 3, 8, 12), T('Lateral Raise (Dumbbell)', 3, 12, 15, 75), T('Triceps Rope Pushdown', 3, 10, 12, 75)] },
  { name: 'Pull', ex: [T('Deadlift (Barbell)', 3, 5, 8, 180), T('Pull Up', 3, 6, 10), T('Seated Cable Row', 3, 8, 12), T('Face Pull (Cable)', 3, 12, 15, 75), T('Hammer Curl (Dumbbell)', 3, 10, 12, 75)] },
  { name: 'Legs', ex: [T('Squat (Barbell)', 3, 6, 10, 180), T('Romanian Deadlift (Barbell)', 3, 8, 10), T('Leg Press (Machine)', 3, 10, 12), T('Lying Leg Curl (Machine)', 3, 10, 12, 75), T('Standing Calf Raise (Machine)', 4, 10, 15, 60)] },
  { name: 'Upper', ex: [T('Bench Press (Barbell)', 4, 6, 10, 180), T('Bent Over Row (Barbell)', 4, 6, 10), T('Overhead Press (Barbell)', 3, 6, 10), T('Lat Pulldown (Cable)', 3, 8, 12), T('Bicep Curl (Dumbbell)', 2, 10, 12, 60), T('Triceps Pushdown (Cable)', 2, 10, 12, 60)] },
  { name: 'Lower', ex: [T('Squat (Barbell)', 4, 6, 10, 180), T('Romanian Deadlift (Barbell)', 3, 8, 10), T('Bulgarian Split Squat', 3, 8, 12), T('Seated Leg Curl (Machine)', 3, 10, 12, 75), T('Standing Calf Raise (Machine)', 3, 10, 15, 60), T('Hanging Leg Raise', 3, 10, 15, 60)] },
  { name: 'Full Body A', ex: [T('Squat (Barbell)', 3, 6, 10, 180), T('Bench Press (Barbell)', 3, 6, 10, 180), T('Bent Over Row (Barbell)', 3, 8, 10), T('Lateral Raise (Dumbbell)', 2, 12, 15, 60), T('Plank', 3, 30, 60, 60)] },
  { name: 'Full Body B', ex: [T('Deadlift (Barbell)', 3, 5, 8, 180), T('Overhead Press (Barbell)', 3, 6, 8), T('Lat Pulldown (Cable)', 3, 8, 12), T('Bulgarian Split Squat', 2, 8, 12), T('Bicep Curl (Dumbbell)', 2, 10, 12, 60)] },
  { name: 'Strength 5×5', ex: [T('Squat (Barbell)', 5, 5, 5, 180), T('Bench Press (Barbell)', 5, 5, 5, 180), T('Bent Over Row (Barbell)', 5, 5, 5, 150)] },
];

export const MUSCLE_COLORS = {
  Chest: 'var(--p)', Back: 'var(--blue)', Shoulders: 'var(--c)', Biceps: 'var(--purple)', Triceps: 'var(--indigo)', Quads: 'var(--ok)',
  Hamstrings: 'var(--teal)', Glutes: 'var(--warn)', Calves: '#a2845e', Abs: 'var(--gold)', Traps: 'var(--water)', Forearms: '#8e8e93',
  'Full body': 'var(--danger)', Cardio: '#ff3b30', Other: 'var(--faint)',
};
export const muscleColor = m => MUSCLE_COLORS[m] || 'var(--faint)';
