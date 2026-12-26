import type { EntryKind, Part, Wiki } from './wiki';
import drawn from './wikiIcons.json';

/** The pictures by who drew them, then by name; tools/baro-icons.mjs puts them there. */
type Drawn = typeof drawn;
export type WikiIcon = { [Author in keyof Drawn]: keyof Drawn[Author] }[keyof Drawn];

const paths = Object.assign({}, ...Object.values(drawn)) as Record<WikiIcon, string>;
/** One path in a box of 512 by 512. */
export const pathOf = (icon: WikiIcon) => paths[icon];

/** The names the authors go by on game-icons.net. */
const names: Record<keyof Drawn, string> = {
  andymeneely: 'Andy Meneely',
  'caro-asercion': 'Caro Asercion',
  darkzaitzev: 'DarkZaitzev',
  delapouite: 'Delapouite',
  faithtoken: 'Faithtoken',
  guard13007: 'Guard13007',
  lorc: 'Lorc',
  lucasms: 'Lucas',
  quoting: 'Quoting',
  rihlsul: 'Rihlsul',
  sbed: 'Sbed',
  skoll: 'Skoll',
  zeromancer: 'Zeromancer',
};
export const iconCredits = {
  authors: Object.values(names).join(', '),
  site: 'https://game-icons.net',
  license: 'https://creativecommons.org/licenses/by/3.0/',
};

type Entries = Partial<Record<WikiIcon, string>>;

/** Which things a picture stands for; what is in none of these lists gets the picture of its kind. */
const talents: Entries = {
  bullseye: 'bountyhunter tastytarget',
  'cargo-crate': 'logisticsexpert mailman scavenger',
  'graduate-cap': 'prodigy egghead peerlearning graduationceremony phdinnuclearphysics journeyman',
  'team-idea': 'inspirationalleader inspiringpresence trickledown playingcatchup',
  'rank-3': 'veteran bootcamp warlord',
  trade: 'travelingtradesman networking blackmarketgenes labcontacts',
  'ship-wheel': 'emergencymaneuvers helmsman apprenticeship_captain',
  cigar: 'sailorwithnoname',
  'shaking-hands': 'camaraderie loyalassistant family',
  'sinking-ship': 'downwiththeship salvagecrew',
  revolver: 'gunsmith quickdraw bigguns',
  'musical-notes': 'steadytune',
  'wolf-head': 'lonewolf',
  'police-badge': 'deputy protectandserve apprenticeship_security',
  'beer-bottle': 'drunkensailor',
  megaphone: 'leadingbyexample affiliation yourreputation campaigning',
  'ribbon-medal': 'commendations',
  medal: 'figurehead',
  'open-book': 'warstories starterquest',
  'medical-pack':
    'firstaidtraining emergencyresponse medicalcompanion apprenticeship_doctor medicalexpertise medicalassistance',
  sprint: 'physicalconditioning skedaddle gunrunner',
  biceps: 'swole buff supersoldiers iamthatguy heavylifting firemanscarry',
  'ammo-box': 'weaponsmith weaponartisan armsrace',
  handcuffs: 'bythebook',
  dynamite: 'dontpushit',
  bullets: 'munitionsexpertise militaryapplications',
  'airtight-hatch': 'boardingparty',
  'harpoon-chain': 'slayer',
  'diving-helmet': 'easyturtle',
  swimfins: 'daringdolphin',
  crosshair: 'specops commando',
  'riot-shield': 'pacificationkit foolhardy',
  'telescopic-baton': 'beatcop',
  'brick-wall': 'stonewall retrofit',
  'bandage-roll': 'crustyseaman',
  'bleeding-wound': 'inordinateexsanguination',
  'heart-beats': 'implacable stayinalive dontdieonme',
  'winchester-rifle': 'rifleman',
  'machine-gun': 'tandemfire',
  'bright-explosion': 'extrapowder',
  coma: 'crewlayabout nonthreatening',
  backpack: 'mule bagitup',
  'death-skull': 'revengesquad',
  'tied-scroll': 'indenturedservitude insurancepolicy healthinsurance',
  bookshelf: 'jengamaster logisticssystems',
  hourglass: 'thewaitinglist',
  'heart-plus': 'anappleaday nobodyimportantdies miracleworker exampleofhealth selfcare',
  'dinosaur-egg': 'thefriendswemade',
  wrench: 'apprenticeship_mechanic quickfixer betterthannew modularrepairs',
  circuitry: 'apprenticeship_engineer',
  'diving-dagger': 'disloyalscum',
  clown: 'enrollintoclowncollege psychoclown',
  'water-gun': 'waterprankster',
  trumpet: 'inspiringtunes chonkyhonks',
  'toy-mallet': 'truepotential',
  'aerial-signal': 'stationengineer',
  plug: 'junctionjunkie gridmaintainer grounded',
  laptop: 'remotemonitor',
  atom: 'funwithfission',
  guitar: 'melodicrespite',
  processor: 'submarineofthings',
  screwdriver: 'aggressiveengineering',
  erlenmeyer: 'samplecollection',
  'gear-hammer': 'heavyhitter',
  'nuclear-bomb': 'nuclearoption',
  fire: 'pyromaniac',
  'battery-pack': 'unlimitedpower',
  'tesla-coil': 'lightningwizard',
  crowbar: 'unstoppablecuriosity',
  reactor: 'cruising buzzing',
  'gas-mask': 'dangerzone',
  gears: 'machinemaniac tinkerer oiledmachinery massproduction',
  'mining-helmet': 'safetyfirst',
  toolbox: 'multifunctional toolmaintenance',
  'boat-propeller': 'engineengineer',
  lungs: 'ballastdenizen',
  'manual-water-pump': 'pumpndump letitdrain',
  'kevlar-vest': 'ironman',
  mining: 'miner',
  cogsplosion: 'residualwaste scrapsavant',
  submarine: 'ironstorm drsubmarine',
  'soldering-iron': 'hullfixer',
  'delivery-drone': 'robotics',
  velociraptor: 'mudraptorwrestler',
  'fire-axe': 'berserker',
  'robot-golem': 'powerarmor',
  pill: 'laresistance',
  drowning: 'nopressure',
  'medical-drip': 'blooddonor',
  dna1: 'geneharvester genesplicer',
  blood: 'bloodybusiness',
  dna2: 'genetampering geneticgenious',
  'medicine-pills': 'vitaminsupplements',
  'plague-doctor-profile': 'plaguedoctor',
  syringe: 'deliverysystem',
  'acid-tube': 'whatastench',
  'poison-bottle': 'macrodosing',
};

const items: Entries = {
  // Worn or carried
  'id-card': 'idcard',
  'captain-hat-profile':
    'captainscap1 captainscap2 captainscap3 captainsseparatistcap1 captainsseparatistcap2 descendantcaptainscap',
  'pirate-coat':
    'captainsuniform1 captainsuniform2 captainsuniform3 captainseparatistsuniform1 captainseparatistsuniform2 captainseparatistsuniform3 captainsuniform1descendant administratorclothes',
  'lab-coat':
    'doctorsuniform1 doctorsuniform2 medicseparatistsuniform1 medicalofficerclothes researcherclothes doctorsuniform1descendant',
  clothes:
    'orangejumpsuit2 engineerseparatistsuniform1 bluejumpsuit1 bluejumpsuit2 mechanicseparatistsuniform1 crewchiefclothes minerclothes engineerjumpsuit1descendant mechanicjumpsuit1descendant',
  't-shirt':
    'assistantclothes watchmanclothes commonerclothes1 quartermasterclothes separatistcommoner1 assistantclothesdescendant commonerclothes1descendant',
  'gas-mask': 'orangejumpsuit1',
  'billed-cap': 'baseballcap descendantassistantscap descendantmediccap descendantcommonershat',
  'mining-helmet': 'descendantengineerhardhat descendantmechanicshelmet',
  'pirate-hat': 'piratecaptainhat piratebandana',
  'kevlar-vest':
    'securityuniform1 securityuniform2 securityuniform3 securityseparatistsuniform1 securitypatrolclothes securityuniform1descendant bodyarmor piratebodyarmor bodyarmordescendant separatistcommoner3 makeshiftarmor',
  helmet:
    'ballistichelmet1 ballistichelmet2 ballistichelmet3 piratehelmet chitinhelmet descendantsecurityhelmet descendantsecurityhelmet2 ironhelmet',
  'riot-shield': 'riotshield',
  clown: 'clownmask clowndivingmask clowncrate clowncostume',
  robe: 'cultistrobes zealotrobes',
  headphones: 'headset autoinjectorheadset',
  'protection-glasses': 'electriciansgoggles plantergoggles thermalgoggles',
  'cyber-eye': 'flashlighteyes thermaleyes',
  'robot-leg':
    'woodenleg prostheticbasicleg prostheticbasicleg_descendant prostheticbasicleg_descendant_fast underwaterscooterlegs',
  'mechanical-arm':
    'hook prostheticbasicarm prostheticbasicarm_descendant prostheticbikehornarm utilityarmprosthetic utilityarmprosthetic_damaged prosthetic_propulsionarm',
  belt: 'toolbelt bandolier safetyharness',
  backpack: 'backpack',
  handcuffs: 'handcuffs',
  'price-tag': 'petnametag',
  // Tools
  toolbox: 'toolbox repairpack',
  'soldering-iron': 'weldingtool plasmacutter',
  'fire-extinguisher': 'extinguisher',
  spray: 'sprayer',
  screwdriver: 'screwdriver screwdriverdementonite screwdriverhardened',
  wrench: 'wrench wrenchdementonite wrenchhardened heavywrench',
  crowbar: 'crowbar crowbardementonite crowbarhardened',
  flashlight: 'flashlight rituallantern flare glowstick',
  crosshair: 'scope',
  'radar-sweep': 'handhelditemfinder handheldsonar',
  'heart-beats': 'healthscanner',
  reactor: 'reactorpda',
  laptop: 'handheldstatusmonitor handheldelectricalmonitor terminal textdisplay numberdisplay computersystems',
  // In the water
  'diving-helmet': 'divingsuit abyssdivingsuit combatdivingsuit pucs divingmask',
  swimfins: 'slipsuit',
  'robot-golem': 'exosuit clownexosuit',
  'scuba-tanks': 'oxygentank oxygenitetank',
  'boat-propeller': 'underwaterscooter cargoscooter',
  'aerial-signal': 'sonarbeacon depthdecoyshell nucleardepthdecoy nucleardepthdecoycheap wificomponent',
  // Weapons and what they shoot
  revolver: 'revolver handcannon',
  'machine-gun': 'smg machinepistol hmg prosthetichmgarm',
  'winchester-rifle': 'rifle assaultrifle kineticcarbine',
  'sawed-off-shotgun': 'shotgun autoshotgun',
  'missile-launcher': 'scrapcannon grenadelauncher chaosbazooka',
  'ray-gun': 'stungun nucleargun',
  'tesla-coil':
    'arcemitter thalescannonammobox thalescannonammoboxchaining thalescannonammoboxpowerful thalescannonammoboxionization chaosbazookacell stungundart stungundartfulgurium',
  'water-gun': 'glooplobber gloopshotgun',
  flamethrower: 'flamer flamerarmprosthetic flamerarmprosthetic_crude',
  'harpoon-chain': 'harpoongun harpooncoilrifle prostheticharpoongun prostheticharpoongun_crude',
  'harpoon-trident': 'spear alienspear explosivespear railgunharpoon coilgunharpoonbox huskstinger spinelingspikeloot',
  bullets: 'revolverround revolverrounddepletedfuel handcannonround riflebullet kineticcarbineammocontainer',
  'machine-gun-magazine': 'smgmagazine smgmagazinedepletedfuel assaultriflemagazine hmgmagazine defensebotammobox',
  'shotgun-rounds': 'shotgunshell shotgunshellblunt shotgunslugexplosive',
  'ammo-box':
    'coilgunammobox physicoriumammobox coilgunammoboxexplosive coilgunammoboxpiercing coilgunammoboxdepletedfuel chaingunammobox chaingunammoboxphysicorium chaingunammoboxshredder pulselaserammobox pulselaserammoboxtrilaser pulselaserammobox_emp pulselaserammobox_overcharge cuttinglaserammo_basic cuttinglaserammo_antiarmor cuttinglaserammo_antibio',
  'artillery-shell':
    'flakcannonammobox flakcannondirectionalammobox flakcannonammoboxphysicorium flakcannonammoboxexplosive flakcannonammoboxgravity railgunshell alienshell railguncanistershell gravityshell',
  'unlit-bomb': 'depthchargeshell',
  'nuclear-bomb':
    'nucleardepthcharge nucleardepthchargecheap nuclearshell nuclearshellcheap 40mmnuke dirtybomb torpedo_nuclear torpedo_supernuke',
  torpedo:
    'torpedo_explosive torpedo_singularity torpedo_hullbuster swarmtorpedoammobox_explosive swarmtorpedoammobox_antiarmor swarmtorpedoammobox_incendiary swarmtorpedoammobox_advanced',
  'airtight-hatch': 'boardingpod torpedo_boarding',
  dynamite: 'uex c4block ic4block compoundn volatilecompoundn nitroglycerin timeddetonator',
  detonator: 'detonator',
  grenade: 'fraggrenade 40mmgrenade fixfoamgrenade suspensiongrenade',
  'stun-grenade': 'stungrenade 40mmstungrenade empgrenade',
  'fire-bottle': 'incendiumgrenade molotovcoctail',
  'goo-explosion': 'chemgrenade 40mmchemgrenade gloopcontainer',
  'telescopic-baton': 'stunbaton',
  'diving-dagger':
    'divingknife divingknifedementonite divingknifehardened ceremonialsword armbladeprosthetic armbladeprosthetic_crude',
  'fire-axe': 'boardingaxe',
  'gear-hammer': 'kinetichammerprosthetic',
  'toy-mallet': 'toyhammer',
  // Medicine
  'bandage-roll': 'antibleeding1',
  'medical-pack': 'antibleeding2 antibleeding3',
  'medical-drip': 'antibloodloss1 antibloodloss2',
  blood: 'alienblood',
  syringe:
    'antidama1 antidama2 antinarc antipsychosis antiparalysis adrenaline hyperzine combatstimulantsyringe endocrinebooster syringegun advancedsyringegun',
  'medicine-pills': 'antibiotics antirad steroids',
  pill: 'opium meth stabilozine deusizine pressurestabilizer',
  'corked-tube':
    'calyxanide morbusineantidote cyanideantidote sufforinantidote deliriumineantidote nuggetvirusantidote huskeggs pomegrenadeextract',
  'poison-bottle':
    'morbusine cyanide radiotoxin sufforin deliriumine paralyzant raptorbaneextract chloralhydrate nuggetvirussyringe',
  'acid-tube': 'sulphuricacid sulphuricacidsyringe',
  erlenmeyer: 'ethanol liquidoxygenite tonicliquid',
  'brain-leak': 'mindsense mindwipe',
  'hand-saw': 'bonesaw',
  dna1: 'genesplicer advancedgenesplicer',
  dna2: 'geneticmaterial_unresearched geneticmaterialcrawler',
  // Materials
  'metal-bar': 'iron tin lead copper zinc aluminium titanium steel titaniumaluminiumalloy physicorium',
  powder: 'phosphorus sodium silicon calcium potassium magnesium lithium chlorine flashpowder fertilizer synthetiflour',
  ore: 'carbon titanite brockite hydroxyapatite ilmenite triphylite',
  radioactive: 'uranium thorium depletedfuel',
  atom: 'fuelrod fulguriumfuelrod thoriumfuelrod fulguriumfuelrodvolatile alienpowercell',
  'crystal-cluster': 'quartz oxygeniteshard sulphuriteshard fulgurium dementonite incendium',
  cubes: 'plastic',
  'car-wheel': 'rubber',
  'rolled-cloth': 'ballisticfiber organicfiber elastin',
  cogsplosion: 'scrap',
  'fuel-tank': 'weldingfueltank incendiumfueltank',
  kidneys: 'swimbladder adrenalinegland',
  'fish-eggs': 'huskeggsbasic mantisroe mantisroe_cooked peanutegg',
  'brick-wall': 'constructionmaterials',
  // Plants
  'lotus-flower': 'fiberplant aquaticpoppy raptorbane',
  algae: 'elastinplant greengrasp greengrasp_cooked',
  mushroom: 'yeastshroom molochbolete molochbolete_cooked',
  'carnivorous-plant': 'paralyxis',
  parmecia: 'slimebacteria',
  orange: 'creepingorange creepingorange_cooked',
  cigar: 'tobaccobud pipetobacco captainspipe cigar',
  wheat: 'halophytegrain halophytegrain_cooked',
  'plant-seed':
    'creepingorangevineseed tobaccovineseed saltvineseed raptorbaneseed snakeplantseed bladderkelp halophytegrainseed greengraspseed seedbag',
  'flower-pot': 'smallplanter largeplanter hydroponicplanter',
  'watering-can': 'wateringcan',
  // Electricity
  'button-finger': 'button descendantbutton',
  lever: 'switch descendantswitch lever descendantlever',
  'battery-pack': 'batterycell fulguriumbatterycell',
  processor: 'circuitbox fpgacircuit',
  'wire-coil': 'wire redwire bluewire orangewire greenwire blackwire brownwire',
  'logic-gate-and': 'andcomponent',
  'logic-gate-or': 'orcomponent',
  'logic-gate-xor': 'xorcomponent',
  'logic-gate-not': 'notcomponent',
  calculator:
    'equalscomponent greatercomponent addercomponent subtractcomponent multiplycomponent dividecomponent powcomponent sincomponent coscomponent tancomponent asincomponent acoscomponent atancomponent roundcomponent ceilcomponent floorcomponent factorialcomponent abscomponent squarerootcomponent modulocomponent',
  'paint-bucket': 'colorcomponent redpaint greenpaint bluepaint blackpaint whitepaint',
  divert: 'concatcomponent relaycomponent multiplexercomponent demultiplexercomponent',
  hourglass: 'delaycomponent',
  cpu: 'memorycomponent',
  'light-bulb': 'lightcomponent growlight',
  'movement-sensor': 'waterdetector smokedetector motiondetector oxygendetector',
  'magnifying-glass': 'signalcheckcomponent regexcomponent',
  circuitry: 'oscillator aliencircuitry',
  'ringing-alarm': 'emergencysiren alarmbuzzer',
  'manual-water-pump': 'portablepump',
  plug: 'linktool',
  'glowing-artifact': 'alientrinket1 alientrinket2 alientrinket3',
  // Learned
  'tied-scroll':
    'machinepistolblueprint rifleblueprint separatistexplosivesblueprint hmgblueprint scrapcannonblueprint advancedsyringegunblueprint advancedgenesplicerblueprint clowncrateblueprint cymbalsblueprint pulselaserammobox_emp_blueprint pulselaserammobox_overcharge_blueprint blueprint_mediumsteelcabinet blueprint_ethanolpowergenerator blueprint_oxygendispenser blueprint_junctionbox blueprint_battery blueprint_supercapacitor blueprint_lamp',
  'usb-key':
    'alienphysicoriumammoblueprint aliengravityammoblueprint alienincendiumblueprint flashlighteyes_blueprint advancedcuttinglaserturretammo_blueprint advancedswarmtorpedoturretammo_blueprint advancedthalescannonturretammo_blueprint advancedlargetorpedoammo_blueprint',
  'open-book': 'skillbooksailorsguide skillbooksubmarinewarfare skillbookhandyseaman skillbookeuropanmedicine',
  'ribbon-medal': 'coalitioncommendation',
  medal: 'coalitionmedal',
  // Food and drink
  meat: 'monstermeat crawlertorso crawlertorso_cooked mudraptorexhausttubes mudraptorexhausttubes_cooked compactedmeatchunk',
  steak:
    'tigerthresherbreastfillet tigerthresherbreastfillet_cooked ferrulusflesh ferrulusflesh_cooked illusoroidmantle illusoroidmantle_cooked ashacleviscera ashacleviscera_cooked',
  'fried-fish':
    'tatterfishfillet tatterfishfillet_cooked hammerheadspawnmeat hammerheadspawnmeat_cooked friedtigerthresher',
  'giant-squid': 'charybtentacle charybtentacle_cooked',
  'milk-carton': 'molochmilk molochmilk_cooked',
  'leeching-worm': 'endwormparasites endwormparasites_cooked',
  'camp-cooking-pot': 'crawlersurprise potroast',
  'bowl-of-rice': 'grainbowlmeat grainbowlfish grainbowlvegetarian',
  banana: 'banana bananapudding bananapeel',
  'dog-bowl': 'food',
  'soda-can': 'energydrink',
  'chocolate-bar': 'proteinbar',
  'beer-bottle': 'beerbottle1 europabrew rum',
  // From creatures
  ribcage: 'molochbone diversremains hammerheadribs',
  'spiked-shell': 'mudraptorshell chitin shellshield endwormshell watchershell',
  'alien-bug': 'crawlermask',
  'dinosaur-egg': 'smallmudraptoregg',
  // For fun and for home
  'drum-kit': 'cymbals',
  trumpet: 'bikehorn',
  guitar: 'guitar',
  'musical-notes': 'harmonica accordion',
  'plastic-duck': 'deepdiverduck',
  'shambling-zombie': 'huskfigurine',
  bookshelf: 'makeshiftshelf',
  'cargo-crate': 'metalcrate artifacttransportcase',
  'wooden-fence': 'creaturecage ranchingfence electrifiedranchingfence',
};

const afflictions: Entries = {
  ribcage: 'internaldamage',
  'broken-bone': 'blunttrauma',
  'ragged-wound': 'lacerations',
  'shark-bite': 'bitewounds',
  'bullet-impacts': 'gunshotwound',
  kidneys: 'organdamage',
  'bright-explosion': 'explosiondamage',
  'bleeding-wound': 'bleeding',
  fire: 'burn',
  'acid-tube': 'acidburn',
  lungs: 'oxygenlow',
  blood: 'bloodloss',
  'knocked-out-stars': 'stun',
  drowning: 'pressure',
  'brain-leak': 'concussion psychosis',
  'worm-mouth': 'huskinfection',
  virus: 'spaceherpes nuggetvirus',
  'divided-spiral': 'invertcontrols',
  'beer-bottle': 'drunk',
  'medicine-pills': 'opiatewithdrawal opiateoverdose opiateaddiction',
  syringe: 'chemaddiction chemwithdrawal',
  radioactive: 'radiationsickness jovianradiation',
  'poison-bottle': 'morbusinepoisoning sufforinpoisoning deliriuminepoisoning cyanidepoisoning',
  coma: 'paralysis',
  vomiting: 'nausea',
  eyestalk: 'watchersgaze',
  'death-skull': 'reaperstax',
  parmecia: 'infection',
  'arm-sling': 'amputationtrauma',
};

const creatures: Entries = {
  'sea-serpent': 'charybdis',
  'fish-scales': 'coelanth',
  'alien-bug': 'crawler crawlerhusk crawlerbroodmother crawler_large',
  'delivery-drone': 'defensebot guardianrepairbot',
  'worm-mouth': 'endworm doomworm cyborgworm',
  cubeforce: 'fractalguardian fractalguardian_emp',
  'fish-monster': 'hammerhead hammerheadgold hammerheadmatriarch',
  'school-of-fish': 'hammerheadspawn',
  'shambling-zombie': 'husk husk_prowler humanhusk husk_chimera',
  'robot-golem': 'husk_exosuit',
  'giant-squid': 'latcher',
  velociraptor: 'mudraptor mudraptor_unarmored mudraptor_pet mudraptor_veteran mudraptor_cyborg',
  'praying-mantis': 'mantis',
  jellyfish: 'moloch molochblack molochbaby',
  'grasping-slug': 'peanut',
  frog: 'psilotoad',
  orange: 'orangeboy',
  'shark-jaws': 'tigerthresher',
  fishbone: 'bonethresher',
  parmecia: 'leucocyte terminalcell',
  eyestalk: 'watcher',
  porcupinefish: 'spineling spineling_giant spineling_morbusine',
  'sea-star': 'pentalith',
  'leeching-worm': 'scurrywag',
  'tropical-fish': 'tatterfish',
  squid: 'illusoroid charyb',
  crab: 'ashacle',
  trilobite: 'ferrulus',
  'cyborg-face': 'cyborg_butcher cyborg_cooker cyborg_mincer',
};

const byId = (lists: Entries) =>
  new Map(Object.entries(lists).flatMap(([icon, ids]) => ids.split(' ').map((id) => [id, icon as WikiIcon] as const)));
/** Exported for the test only. */
export const chosen = {
  talent: byId(talents),
  item: byId(items),
  affliction: byId(afflictions),
  creature: byId(creatures),
};

export const partIcons: Record<Part, WikiIcon> = {
  jobs: 'team-idea',
  items: 'toolbox',
  afflictions: 'virus',
  creatures: 'fish-monster',
  submarines: 'submarine',
};

const kindIcons: Record<string, WikiIcon> = {
  medical: 'medical-pack',
  weapon: 'ammo-box',
  equipment: 'toolbox',
  diving: 'diving-helmet',
  material: 'ore',
  electrical: 'circuitry',
  alien: 'glowing-artifact',
  misc: 'cargo-crate',
};

/** Names of colors that every theme of the site and the app has. */
export type WikiTone = 'mint' | 'coral' | 'slate' | 'sky' | 'amber' | 'violet' | 'pink';
const kindTones: Record<string, WikiTone> = {
  medical: 'mint',
  weapon: 'coral',
  equipment: 'sky',
  diving: 'sky',
  material: 'amber',
  electrical: 'violet',
  alien: 'pink',
  misc: 'slate',
};

const subIcons: Record<string, WikiIcon> = {
  scout: 'periscope',
  attack: 'submarine-missile',
  transport: 'submarine',
  shuttle: 'mini-submarine',
};

/** The picture of one entry and its color; everything has one, also what a later update of the game brings. */
export function pictureOf(
  wiki: Pick<Wiki, 'item' | 'submarine'>,
  kind: EntryKind,
  id: string,
): { icon: WikiIcon; tone: WikiTone } {
  if (kind === 'submarine') return { icon: subIcons[wiki.submarine(id)?.kind ?? ''] ?? 'submarine', tone: 'sky' };
  const icon = chosen[kind].get(id);
  if (kind === 'item') {
    const of = wiki.item(id)?.kind ?? '';
    return { icon: icon ?? kindIcons[of] ?? 'cargo-crate', tone: kindTones[of] ?? 'slate' };
  }
  if (kind === 'talent') return { icon: icon ?? partIcons.jobs, tone: 'amber' };
  if (kind === 'affliction') return { icon: icon ?? partIcons.afflictions, tone: 'coral' };
  return { icon: icon ?? partIcons.creatures, tone: 'violet' };
}
