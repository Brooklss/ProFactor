// Exercise photos: which picture an exercise uses, and where to load it from.
// Photos come from the public-domain Free Exercise DB (github.com/yuhonas/free-exercise-db). The few movements it
// doesn't show use Wikimedia Commons (credits in /ex/CREDITS.md) or, when there is no correct photo, a drawing (art.js).
export const EXT_BASE = 'https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/';
export const RAW_BASE = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/';
const PAGES = 'https://yuhonas.github.io/free-exercise-db/', WIKI = 'https://upload.wikimedia.org/wikipedia/commons/';

// Exercises whose library photo was missing or showed another movement: name | Photo_Id/frame … or @commons photo | note.
// "-" means no photo is right, so the drawing is used. Every one was checked by eye.
const PICKS = `
Thruster (Barbell)|Front_Squat_Clean_Grip/1 Jerk_Balance/1
Burpee|Double_Leg_Butt_Kick/0 Plyo_Push-up/1 Rocket_Jump/1
Dead Hang|Pullups/0
Kelso Shrug|Middle_Back_Shrug/0 Middle_Back_Shrug/1
Sandbag Carry|Sandbag_Load/1
Bayesian Curl (Cable)|Standing_One-Arm_Cable_Curl/0 Standing_One-Arm_Cable_Curl/1
Y Raise|Straight_Raises_on_Incline_Bench/0 Straight_Raises_on_Incline_Bench/1
Lu Raise|Side_Lateral_Raise/0 Side_Lateral_Raise/1 Standing_Dumbbell_Straight-Arm_Front_Delt_Raise_Above_Head/1
Deficit Push Up|Drop_Push/0 Drop_Push/1
T-Bar Row|Bent_Over_Two-Arm_Long_Bar_Row/0 Bent_Over_Two-Arm_Long_Bar_Row/1
Pallof Press|Pallof_Press_With_Rotation/0 Pallof_Press_With_Rotation/1
Nordic Hamstring Curl|Floor_Glute-Ham_Raise/0 Floor_Glute-Ham_Raise/1
Viking Press|@viking
Z Press|Kettlebell_Seated_Press/0 Kettlebell_Seated_Press/1|Shown with a kettlebell
Safety Bar Squat|Olympic_Squat/0 Olympic_Squat/1|Shown with a regular bar
Larsen Press|Wide-Grip_Barbell_Bench_Press/0 Wide-Grip_Barbell_Bench_Press/1|Keep your legs straight, feet off the floor
Pendulum Squat (Machine)|Hack_Squat/0 Hack_Squat/1|Shown on a hack squat machine
Pullover (Machine)|Bent-Arm_Barbell_Pullover/0 Bent-Arm_Barbell_Pullover/1|Shown with a barbell
Waiter Curl|Reverse_Plate_Curls/0 Reverse_Plate_Curls/1|Shown with a plate
Jefferson Curl|Standing_Toe_Touches/0 Standing_Toe_Touches/1|Shown without weight
Reverse Nordic|Looking_At_Ceiling/1|Keep your hips straight as you lean back
Single Leg RDL (Dumbbell)|Kettlebell_One-Legged_Deadlift/0 Kettlebell_One-Legged_Deadlift/1|Shown with a kettlebell
Assault Bike|-
Hip Thrust (Machine)|-
High Knees|Moving_Claw_Series/1 Moving_Claw_Series/0
Butt Kicks|Trail_Running_Walking/1|Bring your heels up to your glutes
Assault Runner|Running_Treadmill/0 Running_Treadmill/1|Shown on a regular treadmill
Skating|Skating/1
Bicycling|@bike
Aqua Jogging|@water
Hiking|@hike
Rucking|@ruck
Running, Outdoor|@run
Walking, Outdoor|@walk
Hill Sprints|@hill
Sprints|@sprint
Shuttle Runs|@shuttle
Jumping Jacks|@jacks
Kettlebell Halo|@halo
Kettlebell Halo with Overhead Extension|@halo
Kettlebell Overhead Triceps Extension|@halo
Kickboard Swimming|@kick
Rowing, On Water|@row
Shadow Boxing|@box
Swimming, Backstroke|@back
Swimming, Breaststroke|@breast
Swimming, Butterfly|@fly
Swimming, Freestyle|@free
`;
// Wikimedia Commons: file, original width, photographer, licence, where the person is (see AIM)
const PD = 'public domain';
export const COMMONS = {
  viking: ['a/a7/Viking_Press1.JPG', 3223, 'Artur Andrzej', 'CC BY-SA 3.0', '72 45 1 1.33'],
  water: ['8/8a/US_Navy_050816-M-4322H-001_Participants_of_the_Marine_Corps_Community_Services_water_aerobics_class_take_a_short_rest_after_treading_water_in_the_pool.jpg', 2924, 'Cpl. Martin R. Harris, U.S. Marine Corps', PD, '52 50 1.8 1.87'],
  hike: ['4/48/BACKPACKNG_IN_THE_MAZE%2C_A_WILD_AND_RUGGED_REGION_IN_THE_HEART_OF_THE_CANYONLANDS._THERE_ARE_NO_TRAILS_HERE_AND_THE..._-_NARA_-_545781.jpg', 3000, 'David Hiser, U.S. National Archives', PD],
  ruck: ['5/5e/2CR_Soldiers_participate_in_ruck_march_for_EIB_and_ESB_%286289714%29.jpg', 5650, 'Sgt. LaShic Patterson, U.S. Army', PD, '48 49 1.6'],
  run: ['a/af/120915-F-KX404-139_%287996341270%29.jpg', 3242, 'U.S. Department of Defense', PD, '31 50 1 1.4'],
  walk: ['9/92/Main_Profile_image.jpg', 690, 'Vlad Kozh', 'CC0', '52 36 1 .68'],
  hill: ['5/57/US_Navy_111208-F-UI176-619_A_runner_sprints_for_the_finish_line_during_the_29th_annual_Grand_Bara_15K_race_in_the_Grand_Bara_Desert%2C_Djibouti.jpg', 4033, 'Staff Sgt. Jonathan Steffen, U.S. Air Force', PD, '69 66 2.2'],
  sprint: ['4/43/Ready%2C_set%2C_go_%28Unsplash%29.jpg', 5184, 'William Stitt', 'CC0'],
  shuttle: ['5/5c/US_service_members_participate_in_German_Armed_Forces_Proficiency_Badge_course_%289326301%29.jpg', 6160, 'Staff Sgt. Marcus Hardy-Bannerman, U.S. Air Force', PD, '43 52 1.4'],
  jacks: ['5/5a/USMC-100229-M-2322L-623.jpg', 1500, 'Sgt. Ray Lewis, U.S. Marine Corps', PD, '49 48 1.3'],
  halo: ['1/19/2-2CR_conduct_Physical_Training_during_AgS19_%285623239%29.jpg', 4800, 'Pfc. Denice Parker, U.S. Army', PD],
  kick: ['2/2a/Kickboards_131120-A-UK001-001.jpg', 4288, 'U.S. Army', PD, '73 28 2 2.22'],
  row: ['0/08/Aviron_2015_-_World_Championships_-_29_%28Olaf_Tufte_-_cropped%29.JPG', 700, 'Shev123', 'CC0', '66 42 1.3 1.4'],
  box: ['c/c2/Muhammad_Ali_training_for_Fight_of_the_Century_%281%29.jpg', 832, 'Larry Spitzer', PD, '45 43 1 .74'],
  bike: ['1/10/CH.ZH.Affoltern-am-Albis_2024-03-30_road-bike-racing_2727.jpg', 8352, 'Roy Egloff', 'CC BY-SA 4.0', '55 50 1'],
  back: ['1/13/2014_Marine_Corps_Trials_120102-M-vz998-328.jpg', 5760, 'Lance Cpl. John Baker, U.S. Marine Corps', PD, '38 47 1.5'],
  breast: ['e/ee/40._Schwimmzonen-_und_Mastersmeeting_Enns_2017_100m_Brust_Damen-9834.jpg', 3301, 'Isiwal', 'CC BY-SA 4.0', '51 48 1.15'],
  fly: ['1/1f/2018_Speedo_meeting_Wels_100m_Butterfly_Gruber_Denise-1938.jpg', 4001, 'Isiwal', 'CC BY-SA 4.0'],
  free: ['8/82/FrontCrawlSwimming.JPG', 1024, 'Chris 73', PD],
  birddog: ['8/82/Bird_dog_exercise.jpg', 6000, 'PTPioneer (ptpioneer.com)', 'CC BY 2.0', '48 52 1'],
  revplank: ['e/e2/Putvottanasana_-_Upward_Plank_Pose_1_-_Diagonal_View.jpg', 4500, 'lululemon athletica', 'CC BY 2.0', '41 48 1'],
  lever: ['4/43/Donauinsel_Hangwaage.jpg', 1200, 'Simon Höger', 'CC BY 4.0', '58 50 1.2 .75'],
  wallball: ['6/61/Soldier_tosses_a_medicine_ball_while_working_out_DVIDS462753.jpg', 2576, 'Sgt. Justin A. Naylor, U.S. Army', PD, '48 38 1 .62'],
  climb: ['4/47/2008-08-05_Climber_at_Vertical_Edge.jpg', 2592, 'Ildar Sagdejev', 'CC BY-SA 4.0', '45 50 1 .67'],
  snow: ['8/85/272-foto-de-snowboard.jpg', 800, '73.santi', PD, '46 50 1.7 1.42'],
  ski: ['c/ca/Declan_McCormack_Slalom_race.jpg', 1040, 'Alpine Ontario', 'CC BY-SA 4.0', '44 54 1.3 1.41'],
};
// The round thumbnail is cropped around the person automatically. These are the ones it got wrong:
// photo, then where the middle of the person is (% from the left, % from the top), how close, and the shape if not 1.5 wide
const AIM = `
Anti-Gravity_Press/0 60 50 1
Band_Hip_Adductions/0 45 50 1
Body-Up/0 72 60 1
Bottoms_Up/0 43 65 1.2 .67
Box_Skip/0 24 48 1.2
Cable_Hip_Adduction/0 57 50 1
Chest_Push_multiple_response/0 80 55 1.2
Chin_To_Chest_Stretch/0 58 55 1
Circus_Bell/0 56 55 1.4
Depth_Jump_Leap/0 34 50 1.15
Double_Leg_Butt_Kick/0 51 60 1.7
EZ-Bar_Skullcrusher/0 67 50 1
Fast_Skipping/0 36 54 1.5
Front_Cone_Hops_or_hurdle_hops/0 53 48 1.3 .67
Hurdle_Hops/0 52 48 1.6 .67
Inverted_Row_with_Straps/0 72 55 1
Kettlebell_Pirate_Ships/0 50 38 1 .67
Knee_Tuck_Jump/0 49 64 1.8
Landmine_180s/0 68 48 1 .67
Lateral_Box_Jump/0 37 52 1 .67
Lateral_Cone_Hops/0 9 65 1.3
Linear_3-Part_Start_Technique/0 80 52 1.8
Moving_Claw_Series/0 74 40 1.7
Moving_Claw_Series/1 73 39 1.7
One-Arm_High-Pulley_Cable_Side_Bends/0 42 42 1 .67
Prowler_Sprint/0 76 40 1.3
Quick_Leap/0 54 49 1.5 .67
Return_Push_from_Stance/0 62 56 1.6 .67
Rocket_Jump/0 52 70 1.5
Side_Hop-Sprint/0 68 50 1.1 .67
Side_Standing_Long_Jump/0 72 57 1.6
Side_to_Side_Box_Shuffle/0 75 50 1.05 .67
Single-Arm_Push-Up/0 41 47 1.7
Single-Leg_Hop_Progression/0 28 55 1.4
Single-Leg_Lateral_Hop/0 31 55 1.2
Skating/1 67 52 1.2
Sled_Reverse_Flye/0 14 43 1.6
Sled_Row/0 21 43 1.6
Standing_Dumbbell_Press/0 40 50 1
Standing_Hip_Circles/0 49 58 1.15
Standing_Long_Jump/0 37 58 1.9
Stride_Jump_Crossover/0 45 62 1.3
Tire_Flip/0 30 50 1
Trail_Running_Walking/1 60 45 1.2
Vertical_Swing/0 45 60 1.3
`;
/** CSS that puts the person in the middle of a square: "x y closeness [width / height]" in percent. */
export function aimStyle(spec) {
  const [x, y, z, ratio = 1.5] = spec.split(' ').map(Number), clamp = v => Math.min(1, Math.max(0, v)), pc = v => `${Math.round(v * 1000) / 10}%`;
  const along = (at, len) => { // one direction: at = 0–1 along the photo, len = its length in square-widths
    const pos = len > 1.001 ? clamp((at * len - 0.5) / (len - 1)) : 0.5, inBox = at * len - pos * (len - 1);
    return [pos, z > 1 ? clamp((0.5 - inBox * z) / (1 - z)) : 0.5];
  };
  const [px, ox] = along(x / 100, Math.max(1, ratio)), [py, oy] = along(y / 100, Math.max(1, 1 / ratio));
  return `object-position:${pc(px)} ${pc(py)}${z > 1 ? `;transform:scale(${z});transform-origin:${pc(ox)} ${pc(oy)}` : ''}`;
}
const wikiURL = (file, width, w) => WIKI + (width > w ? `thumb/${file}/${w}px-${file.slice(5)}` : file);
/** The two addresses Wikimedia serves thumbnails from. */
const wikiHosts = url => [url, ...(url.includes('/thumb/') ? [url.replace('//upload.', '//thumb.')] : [])];
export const libPhoto = (id, n) => `${EXT_BASE}exercises/${id}/${n}.jpg`;

const norm = s => String(s || '').trim().toLowerCase();
/** The words of a name in any order, so "Dumbbell Bench Press" also finds "Bench Press (Dumbbell)". */
export const wordKey = s => (norm(s).match(/[a-z0-9]+/g) || []).sort().join(' ');
const aims = new Map(AIM.trim().split('\n').map(l => { const i = l.indexOf(' '); return [libPhoto(...l.slice(0, i).split('/')), l.slice(i + 1)]; }));
/** The pictures a line names, "@water" (Wikimedia) or "Photo_Id/0 Photo_Id/1" (library): { imgs, thumb, by, lic, page }. */
export function picsFrom(pics) {
  if (pics[0] === '@') {
    const [file, width, by, lic, aim] = COMMONS[pics.slice(1)], thumb = wikiURL(file, width, aim && +aim.split(' ')[2] > 1.25 ? 500 : 250);
    if (aim) aims.set(thumb, aim);
    return { by, lic, imgs: [wikiURL(file, width, 960)], thumb, page: `https://commons.wikimedia.org/wiki/File:${file.slice(5)}` };
  }
  const imgs = pics.split(' ').map(p => libPhoto(...p.split('/')));
  return { imgs, thumb: imgs[0] };
}
/** Every chosen picture: { name, draw } or { name, imgs, thumb, note, by, lic, page }. */
export const CHOSEN = PICKS.trim().split('\n').map(l => {
  const [name, pics, note] = l.split('|');
  return pics === '-' ? { name, draw: true } : { name, note, ...picsFrom(pics) };
});
const chosen = new Map(CHOSEN.map(c => [wordKey(c.name), c]));
export const chosenPic = name => chosen.get(wordKey(name)) || null;

/** The path inside the photo library, whichever host the address points to, or ''. */
const libPath = url => (/^https:\/\/(?:cdn\.jsdelivr\.net\/gh\/yuhonas\/free-exercise-db@main|yuhonas\.github\.io\/free-exercise-db|raw\.githubusercontent\.com\/yuhonas\/free-exercise-db\/main)\/(exercises\/.+)$/.exec(url || '') || [])[1] || '';
export const isLibPhoto = url => !!libPath(url);
/** Addresses to try in turn. The photo hosts sometimes refuse a file, so each library photo has four places to come from.
 *  Small ones are cropped around the person by a free resizing service (~3 KB instead of ~60 KB). */
export function sources(url, small) {
  const p = libPath(url);
  if (!p) return url?.startsWith(WIKI) ? wikiHosts(url) : [url];
  const fit = small ? aims.has(EXT_BASE + p) ? '&w=360&output=webp&q=72' : '&w=128&h=128&fit=cover&a=attention&output=webp&q=72' : '&w=800&output=webp&q=80';
  return [`https://wsrv.nl/?url=${encodeURIComponent(RAW_BASE.slice(8) + p)}${fit}`, EXT_BASE + p, PAGES + p, RAW_BASE + p];
}
const attr = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
/** <img> that moves on to the next address by itself when one fails. `last`: a drawing to end with. */
export function picImg(url, { small, alt = '', last = '', extra = '' } = {}) {
  const aim = small && aims.get(libPath(url) ? EXT_BASE + libPath(url) : url), style = aim ? aimStyle(aim) : '';
  const [first, ...rest] = [...sources(url, small), ...(last ? [last] : [])];
  return `<img src="${attr(first)}" data-alt="${attr(rest.join('|'))}" alt="${attr(alt)}"${style ? ` style="${style}"` : ''}${small ? ' loading="lazy"' : ''} decoding="async"${extra}>`;
}
function nextSource(im) {
  const box = im.parentNode, q = im.dataset.alt ? im.dataset.alt.split('|') : [], u = q.shift();
  if (!box) return;
  if (u) {
    im.dataset.alt = q.join('|');
    if (u.startsWith('/ex/')) { box.classList.remove('photo', 'own'); box.classList.add('art'); im.removeAttribute('style'); }
    im.src = u;
    return;
  }
  if (box.classList.contains('ex-ava')) { // nothing loads (offline and never seen): initials
    box.classList.remove('img', 'art', 'photo', 'own');
    im.replaceWith(box.querySelector('.ex-check') ? '' : box.dataset.ini || '');
  } else if (box.classList.contains('ex-photo')) {
    im.remove();
    const n = box.querySelectorAll('img').length;
    box.classList.remove('anim', 'n2', 'n3');
    if (n > 1) box.classList.add('anim', `n${n}`); else if (!n) box.classList.add('gone');
  }
}
document.addEventListener('error', e => { const im = e.target; if (im && im.tagName === 'IMG' && im.dataset.alt !== undefined) nextSource(im); }, true);

let kept = false;
/** Saves the pictures of the exercises you use, so they show in a gym with no signal. Once per visit, a few at a time.
 *  pics: what exPic() returns. */
export async function keepPics(pics) {
  if (kept || !pics.length || !navigator.onLine || !navigator.serviceWorker?.controller || !('caches' in self)) return;
  kept = true;
  const jobs = pics.flatMap(p => [sources(p.thumb, true), ...p.imgs.map(u => sources(u))]).filter(s => /^(https:|\/ex\/)/.test(s[0])).slice(0, 200);
  const save = async list => {
    for (const u of list) if (await caches.match(u, { ignoreVary: true })) return;
    for (const u of list) { try { if ((await fetch(u)).ok) return; } catch { if (!navigator.onLine) return; } }
  };
  const run = async () => { for (let j; (j = jobs.shift());) await save(j); };
  await Promise.all([run(), run(), run()]);
}
