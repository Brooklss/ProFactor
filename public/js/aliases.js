// Other names for exercises, mostly the ones Hevy uses, so imported workouts get a picture and how-to steps too.
// name | the same exercise in the app, or pictures the way pics.js names them | note when the picture isn't exactly it.
// Every one was checked by eye.
import { picsFrom, wordKey } from './pics.js';

const LIST = `
21s Bicep Curl|Bicep Curl (Barbell)|7 reps in the lower half, 7 in the upper half, 7 full
Ab Scissors|Scissor Kick
Ab Wheel|Ab Wheel Rollout
Aerobics|Jumping Jacks
Around The World|Around The Worlds
Assisted Pistol Squats|Pistol Squat|Shown with a kettlebell. Hold on to something
Back Extension (Hyperextension)|Back Extension
Back Extension (Machine)|Back Extension|Shown on a bench, not the seated machine
Back Extension (Weighted Hyperextension)|Back Extension|Shown without weight
Ball Slams|Medicine Ball Slam
Band Pullaparts|Band Pull Apart
Behind the Back Bicep Wrist Curl (Barbell)|Standing Palms-Up Barbell Behind The Back Wrist Curl
Behind the Back Curl (Cable)|Bayesian Curl (Cable)
Bench Dip|Bench Dips
Bench Press (Cable)|Cable Chest Press
Bent Over Row (Band)|Bent Over Row (Barbell)|Shown with a barbell
Bent Over Row (Dumbbell)|Bent Over Two-Dumbbell Row
Bicep Curl (Suspension)|Bicep Curl (Cable)|Shown with a cable
Bicycle Crunch Raised Legs|Air Bike
Bicycle Crunch|Air Bike
Bird Dog|@birddog
Boxing|Shadow Boxing
Burpee Over the Bar|Burpee
Butterfly (Pec Deck)|Pec Deck (Machine)
Cable Core Palloff Press|Pallof Press
Cable Fly Crossovers|Cable Fly
Cable Twist (Down to up)|Standing Cable Lift
Cable Twist (Up to down)|Cable Woodchop
Calf Extension (Machine)|Calf Press
Calf Press (Machine)|Calf Press (Leg Press)
Chest Dip (Assisted)|Chest Dip|Shown without help
Chest Dip (Weighted)|Chest Dip|Shown without weight
Chest Fly (Band)|Cross Over - With Bands
Chest Fly (Machine)|Pec Deck (Machine)
Chest Fly (Suspension)|Cable Fly|Shown with cables
Chest Press (Band)|Standing Cable Chest Press|Shown with cables
Chest Supported Incline Row (Dumbbell)|Dumbbell Incline Row
Chest Supported Y Raise (Dumbbell)|Y Raise
Chin Up (Assisted)|Chin Up|Shown without help
Chin Up (Weighted)|Chin Up|Shown without weight
Clamshell|Side_Bridge/0|Start like this with your knees bent, then open the top knee
Clap Push Ups|Plyo Push-up
Climbing|@climb
Crunch (Machine)|Ab Crunch Machine
Crunch (Weighted)|Weighted Crunches
Curtsy Lunge (Dumbbell)|Reverse Lunge with Torso Rotation|Shown without dumbbells and with a twist. Step back and across
Cycling|Bicycling
Deadlift (Band)|Deadlift with Bands|Shown with a barbell and bands
Deadlift (Dumbbell)|Romanian Deadlift (Dumbbell)|Bend your knees more and start from the floor
Deadlift (Smith Machine)|Smith Machine Stiff-Legged Deadlift|Bend your knees more and start from the floor
Deadlift High Pull|Kettlebell Sumo High Pull|Shown with a kettlebell
Decline Bench Press (Machine)|Leverage Decline Chest Press
Decline Bench Press (Smith Machine)|Decline Smith Press
Decline Chest Fly (Dumbbell)|Decline Dumbbell Flyes
Decline Crunch (Weighted)|Decline Crunch|Shown without weight
Dragonfly|Dragon Flag
Dumbbell Snatch|One-Arm Kettlebell Snatch|Shown with a kettlebell
Dumbbell Squeeze Press|Dumbbell Bench Press with Neutral Grip|Press the dumbbells together all the way
EZ Bar Biceps Curl|EZ Bar Curl
Flat Leg Raise|Flat Bench Lying Leg Raise
Floor Triceps Dip|Bench Dips|Shown on a bench
Frog Jumps|Frog Hops
Frog Pumps (Dumbbell)|Frog Pump
Front Lever Hold|@lever|Shown on rings
Front Lever Raise|@lever|Shown on rings, at the top of the raise
Front Raise (Band)|Front Raise (Dumbbell)|Shown with dumbbells
Front Raise (Barbell)|Standing Front Barbell Raise Over Head|Stop at shoulder height
Front Raise (Suspension)|Front Raise (Dumbbell)|Shown with dumbbells
Front Squat|Front Squat (Barbell)
Full Squat|Squat (Barbell)
Glute Kickback (Machine)|Cable Kickback|Shown with a cable
Glute Kickback on Floor|Glute Kickback
Gorilla Row (Kettlebell)|Alternating Kettlebell Row
Hammer Curl (Band)|Hammer Curl (Dumbbell)|Shown with dumbbells
Hammer Curl (Cable)|Cable Hammer Curls - Rope Attachment
Handstand Hold|Handstand_Push-Ups/0|Shown as a push up: stay at the top
Hanging Knee Raise|Alternating Hanging Knee Raises
Heel Taps|Alternate Heel Touchers
High Knee Skips|Fast Skipping
HIIT|Sprints
Hip Thrust (Smith Machine)|Hip Thrust (Barbell)|Shown with a barbell
Hip Thrust|Hip Thrust (Barbell)
Hollow Rock|Hollow Body Hold
Horizontal Triceps Press|Dip Machine|Shown on a dip machine
Incline Chest Fly (Dumbbell)|Incline Dumbbell Flyes
Incline Chest Press (Machine)|Leverage Incline Chest Press
Incline Push Ups|Incline Push-Up
Iso-Lateral Chest Press (Machine)|Chest Press (Machine)
Iso-Lateral High Row (Machine)|Leverage High Row
Iso-Lateral Low Row|Chest Supported Row (Machine)
Iso-Lateral Row (Machine)|Chest Supported Row (Machine)
Jack Knife (Suspension)|Suspended Reverse Crunch
Jump Shrug|Clean Shrug|Jump as you shrug
Jump Squat|Freehand Jump Squat
Jumping Jack|Jumping Jacks
Jumping Lunge|Scissors Jump
Kettlebell Around the World|Kettlebell Halo|Shown around the head
Kettlebell Clean|One-Arm Kettlebell Clean
Kettlebell Curl|Bicep Curl (Dumbbell)|Shown with dumbbells
Kettlebell Goblet Squat|Goblet Squat
Kettlebell High Pull|Kettlebell Sumo High Pull
Kettlebell Shoulder Press|Alternating Kettlebell Press
Kettlebell Snatch|One-Arm Kettlebell Snatch
Kettlebell Turkish Get Up|Turkish Get Up
Kipping Pull Up|Pull Up|Shown without the swing
Knee Raise Parallel Bars|Knee/Hip Raise On Parallel Bars
Kneeling Pulldown (band)|Lat Pulldown (Cable)|Shown on a cable machine
Kneeling Push Up|Push Up|Shown on the toes. Rest on your knees
L-Sit Hold|L-Sit
Landmine 180|Landmine 180's
Landmine Row|T-Bar Row
Landmine Squat and Press|Landmine Press
Lat Pulldown (Band)|Lat Pulldown (Cable)|Shown on a cable machine
Lat Pulldown (Machine)|Lat Pulldown (Cable)
Lat Pulldown - Close Grip (Cable)|Close Grip Lat Pulldown
Lateral Band Walks|Monster Walk
Lateral Leg Raises|Side Leg Raises
Lateral Lunge|Barbell Side Split Squat|Shown with a barbell
Lateral Raise (Band)|Lateral Raise - With Bands
Lateral Squat|Barbell Side Split Squat|Shown with a barbell
Leg Press Horizontal (Machine)|Leg Press (Machine)|Shown on an angled machine
Leg Raise Parallel Bars|Knee/Hip Raise On Parallel Bars|Keep your legs straight
Low Cable Fly Crossovers|Low Cable Crossover
Low Row (Suspension)|Suspended Row
Lunge|Walking Lunge
Lying Knee Raise|Bent-Knee Hip Raise
Lying Leg Raise|Flat Bench Lying Leg Raise|Shown on a bench
Lying Neck Curls (Weighted)|Neck Curl (Plate)
Lying Neck Curls|Neck Curl (Plate)|Shown with a plate
Lying Neck Extension (Weighted)|Lying Face Down Plate Neck Resistance
Lying Neck Extension|Lying Face Down Plate Neck Resistance|Shown with a plate
Meadows Rows (Barbell)|Meadows Row
Mountain Climber|Mountain Climbers
Negative Pull Up|Pull Up|Start at the top and lower slowly
Neutral Grip Lat Pulldown|V-Bar Pulldown
Nordic Hamstrings Curls|Nordic Hamstring Curl
Oblique Crunch|Oblique Crunches
Overhead Dumbbell Lunge|Lunge (Dumbbell)|Hold the dumbbells overhead
Overhead Plate Raise|Front Plate Raise|Go on until the plate is overhead
Overhead Press (Dumbbell)|Standing Dumbbell Press
Overhead Press (Smith Machine)|Smith Machine Overhead Shoulder Press
Pause Bench Press (Barbell)|Bench Press (Barbell)
Pike Pushup|Handstand Push Up|Shown from a handstand, the harder version
Pinwheel Curl (Dumbbell)|Cross Body Hammer Curl
Plank Pushup|Plank/1 Pushups/0
Plate Curl|Bicep Curl (Barbell)|Shown with a barbell
Plate Press|Svend Press
Plate Squeeze (Svend Press)|Svend Press
Preacher Curl (Barbell)|Preacher Curl (EZ Bar)|Shown with an EZ bar
Preacher Curl (Dumbbell)|One Arm Dumbbell Preacher Curl
Press Under|Heaving Snatch Balance
Pull Up (Assisted)|Band Assisted Pull-Up|Shown with a band
Pull Up (Band)|Band Assisted Pull-Up
Push Up (Weighted)|Push Up|Shown without weight
Push Up - Close Grip|Diamond Push Up
Rear Delt Reverse Fly (Cable)|Cable Rear Delt Fly
Rear Delt Reverse Fly (Dumbbell)|Rear Delt Fly (Dumbbell)
Rear Delt Reverse Fly (Machine)|Reverse Fly (Machine)
Rear Kick (Machine)|Cable Kickback|Shown with a cable
Renegade Row (Dumbbell)|Alternating Renegade Row|Shown with kettlebells
Reverse Bar Grip Triceps Pushdown|Reverse Grip Triceps Pushdown
Reverse Curl (Dumbbell)|Standing Dumbbell Reverse Curl
Reverse Fly Single Arm (Cable)|Bent Over Low-Pulley Side Lateral
Reverse Grip Concentration Curl|Concentration Curl|Turn your palm down
Reverse Grip Lat Pulldown (Cable)|Underhand Cable Pulldowns
Reverse Lunge (Barbell)|Dumbbell Rear Lunge|Shown with dumbbells
Reverse Lunge (Dumbbell)|Dumbbell Rear Lunge
Reverse Lunge|Dumbbell Rear Lunge|Shown with dumbbells
Reverse Plank|@revplank
Ring Pull Up|Pull Up|Shown on a bar
Ring Push Up|Suspended Push-Up
Rollerskating|Skating
Rope Cable Curl|Cable Hammer Curls - Rope Attachment
Running|Running, Outdoor
Russian Twist (Bodyweight)|Russian Twist
Russian Twist (Weighted)|Russian Twist|Shown without weight
Scapular Pull Ups|Scapular Pull-Up
Seated Cable Row - Bar Grip|Seated Cable Row|Shown with a V handle
Seated Cable Row - Bar Wide Grip|Seated Cable Row|Shown with a V handle
Seated Cable Row - V Grip (Cable)|Seated Cable Row
Seated Chest Flys (Cable)|Cable Fly|Shown standing
Seated Dip Machine|Dip Machine
Seated Incline Curl (Dumbbell)|Incline Curl (Dumbbell)
Seated Lateral Raise (Dumbbell)|Seated Side Lateral Raise
Seated Overhead Press (Barbell)|Seated Barbell Military Press
Seated Overhead Press (Dumbbell)|Seated Shoulder Press (Dumbbell)
Seated Palms Up Wrist Curl|Wrist Curl (Dumbbell)
Seated Row (Machine)|Chest Supported Row (Machine)
Seated Shoulder Press (Machine)|Shoulder Press (Machine)
Seated Wrist Extension (Barbell)|Seated Palms-Down Barbell Wrist Curl
Shoulder Extension|Straight Arm Pulldown
Shoulder Press (Machine Plates)|Leverage Shoulder Press
Shoulder Taps|Pushups/0|Start here, then tap one shoulder at a time
Shrug (Cable)|Cable Shrugs
Shrug (Machine)|Leverage Shrug
Shrug (Smith Machine)|Smith Machine Behind the Back Shrug|Shown with the bar behind
Side Bend|Dumbbell Side Bend|Shown with a dumbbell
Single Arm Cable Row|Seated One-arm Cable Pulley Rows
Single Arm Curl (Cable)|Standing One-Arm Cable Curl
Single Arm Landmine Press (Barbell)|Single-Arm Linear Jammer
Single Arm Lat Pulldown|One Arm Lat Pulldown
Single Arm Lateral Raise (Cable)|Lateral Raise (Cable)
Single Arm Tricep Extension (Dumbbell)|Standing One-Arm Dumbbell Triceps Extension
Single Arm Triceps Pushdown (Cable)|Cable One Arm Tricep Extension
Single Leg Extensions|Single-Leg Leg Extension
Single Leg Hip Thrust (Dumbbell)|Single Leg Glute Bridge|Shown from the floor, without weight
Single Leg Hip Thrust|Single Leg Glute Bridge|Shown from the floor
Single Leg Press (Machine)|Leg Press (Machine)|Shown with both legs
Single Leg Romanian Deadlift (Barbell)|Single Leg RDL (Dumbbell)
Single Leg Romanian Deadlift (Dumbbell)|Single Leg RDL (Dumbbell)
Single Leg Standing Calf Raise (Barbell)|Standing Barbell Calf Raise|Shown with both legs
Single Leg Standing Calf Raise (Dumbbell)|Standing Dumbbell Calf Raise|Shown with both legs
Single Leg Standing Calf Raise (Machine)|Standing Calf Raise (Machine)|Shown with both legs
Single Leg Standing Calf Raise|Calf Raise On A Dumbbell|Shown with both legs
Sit Up (Weighted)|Sit-Up|Shown without weight
Skiing|@ski
Skullcrusher (Barbell)|Skullcrusher (EZ Bar)|Shown with an EZ bar
Skullcrusher (Dumbbell)|Lying Dumbbell Tricep Extension
Snowboarding|@snow
Spider Curl (Barbell)|Spider Curl
Spider Curl (Dumbbell)|Dumbbell Prone Incline Curl
Spiderman|Spider Crawl
Spinning|Stationary Bike
Split Squat (Dumbbell)|Lunge (Dumbbell)|Keep both feet where they are
Squat (Band)|Squats - With Bands
Squat (Machine)|Hack Squat (Machine)
Squat (Suspension)|Bodyweight Squat|Shown without straps
Squat Row|Seated Cable Row|Shown seated. Stand, and squat before each row
Stair Machine (Floors)|Stair Climber
Stair Machine (Steps)|Stair Climber
Standing Cable Glute Kickbacks|Cable Kickback
Standing Calf Raise (Smith)|Smith Machine Calf Raise
Standing Calf Raise|Calf Raise On A Dumbbell
Standing Leg Curls|Standing Leg Curl
Standing Military Press (Barbell)|Overhead Press (Barbell)
Step Up|Step Up (Dumbbell)|Shown with dumbbells
Sternum Pull up (Gironda)|Gironda Sternum Chins
Stiff Leg Deadlift|Stiff Leg Deadlift (Barbell)
Straight Arm Lat Pulldown (Cable)|Straight Arm Pulldown
Straight Leg Deadlift|Stiff Leg Deadlift (Barbell)
Stretching|World's Greatest Stretch
Sumo Squat (Barbell)|Wide Stance Barbell Squat
Sumo Squat (Dumbbell)|Plie Dumbbell Squat
Sumo Squat (Kettlebell)|Plie Dumbbell Squat|Shown with a dumbbell
Sumo Squat|Plie Dumbbell Squat|Shown with a dumbbell
Swimming|Swimming, Freestyle
Thruster (Dumbbell)|Kettlebell Thruster|Shown with kettlebells
Toe Touch|Toe Touchers
Toes to Bar|Hanging Pike
Treadmill|Treadmill Run
Triceps Dip (Assisted)|Triceps Dip|Shown without help
Triceps Dip (Weighted)|Triceps Dip|Shown without weight
Triceps Extension (Barbell)|Standing Overhead Barbell Triceps Extension
Triceps Extension (Cable)|Overhead Triceps Extension (Cable)
Triceps Extension (Dumbbell)|Overhead Triceps Extension (Dumbbell)
Triceps Extension (Suspension)|Body Tricep Press|Shown on a bar
Triceps Kickback (Cable)|Triceps Kickback (Dumbbell)|Shown with a dumbbell
Triceps Press (Machine)|Dip Machine
Triceps Pressdown|Triceps Pushdown (Cable)
Upright Row (Dumbbell)|Standing Dumbbell Upright Row
V Up|Jackknife Sit-Up
Vertical Traction (Machine)|Lat Pulldown (Cable)|Shown on a cable machine
Waiter Curl (Dumbbell)|Waiter Curl
Walking Lunge (Dumbbell)|Lunge (Dumbbell)
Walking|Walking, Outdoor
Wall Ball|@wallball
Wall Sit|Bodyweight_Squat/1|Lean your back on a wall and hold
Warm Up|Arm Circles
Wide Elbow Triceps Press (Dumbbell)|Tate Press
Wide Pull Up|Pull Up
Yoga|Child's Pose
Zottman Curl (Dumbbell)|Zottman Curl
`;
const exact = s => String(s).trim().toLowerCase(), words = s => wordKey(String(s).replace(/'/g, ''));
export const ALIASES = LIST.trim().split('\n').map(l => {
  const [name, to, note] = l.split('|');
  return { name, note, ...(/^@|\/\d/.test(to) ? picsFrom(to) : { to }) };
});
// the exact name first: "Cable Twist (Up to down)" and "(Down to up)" are the same words
const byName = new Map(ALIASES.map(a => [exact(a.name), a])), byWords = new Map(ALIASES.map(a => [words(a.name), a]));
const find = name => byName.get(exact(name)) || byWords.get(words(name));
/** Whether the other exercise's steps fit this one too: they do unless the note says the movement or the equipment differs. */
export const sameSteps = a => !a.note || /^Shown without (weight|help)/.test(a.note);
const EXTRA = /\s*\(?\b(weighted|bodyweight|paused?)\b\)?/i;
/** What to show for a name the app doesn't have: { to: another exercise } or { imgs, thumb }, each with a note, or null. */
export function aliasOf(name) {
  const a = find(name);
  if (a) return a;
  const base = String(name).replace(EXTRA, '').trim(); // "Bulgarian Split Squat (Weighted)" is a Bulgarian Split Squat
  return base && base !== String(name).trim() ? { ...(find(base) || { to: base }), ...(/weighted/i.test(name) ? { note: 'Shown without weight' } : {}) } : null;
}
