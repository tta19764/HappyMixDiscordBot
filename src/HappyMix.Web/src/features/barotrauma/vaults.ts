/** Plans of the two rooms an artifact can lie in, drawn by hand after the game's own layout; the site and the app share them. */
export interface VaultPlan {
  walls: string;
  doors: string;
  /** Doors that open by themselves: the ways in. */
  entrances: string;
  artifact: { x: number; y: number; width: number; height: number };
  /** The steps name them by these letters; what has none is not needed. */
  marks: { x: number; y: number; label?: string; terminal?: boolean }[];
}

export const planSize = { width: 1400, height: 1330 };

/** By the chapter of the guide. */
export const vaults: Record<string, VaultPlan> = {
  buttons: {
    walls:
      'M90 770V70H1320V770M90 940V1000Q120 1280 380 1280H1030Q1290 1280 1320 1000V940M330 70V225M330 292V533M330 600V670H90M90 380H330M1092 70V225M1092 292V533M1092 600V670H1320M1320 380H1092M536 70V255H642M881 70V255H811M625 755H493V960H447M793 755H917V960H1320M90 960H278',
    doors: 'M330 225V292M330 533V600M1092 225V292M1092 533V600M642 255H811M625 755H793M278 960H447',
    entrances: 'M90 770V940M1320 770V940',
    artifact: { x: 604, y: 1010, width: 204, height: 230 },
    marks: [
      { x: 543, y: 330 },
      { x: 440, y: 390 },
      { x: 980, y: 390 },
      { x: 870, y: 335, label: 'A' },
      { x: 870, y: 490, label: 'B' },
      { x: 200, y: 250, label: 'C' },
      { x: 1216, y: 250, label: 'D' },
      { x: 543, y: 490, label: 'E' },
      { x: 200, y: 560, label: 'F' },
      { x: 1216, y: 560, label: 'G' },
      { x: 710, y: 165, label: 'H' },
      { x: 210, y: 1070, label: 'J' },
    ],
  },
  terminals: {
    walls:
      'M627 1210H68V150H720C760 40 1218 20 1218 400V555H1311V583M797 1210H1218V780M1311 753V780H1028M478 150V212M478 279V500M478 568V630M68 630H194M362 630H490V995M1218 400H691V595M691 662V965',
    doors: 'M478 212V279M478 500V568M194 630H362M490 995V1210M490 965H691M691 595V662',
    entrances: 'M627 1210H797M1311 583V753',
    artifact: { x: 165, y: 880, width: 204, height: 290 },
    marks: [
      { x: 1053, y: 880, label: 'A' },
      { x: 600, y: 480, label: 'B', terminal: true },
      { x: 640, y: 245, label: 'C', terminal: true },
      { x: 1060, y: 240, label: 'D' },
      { x: 160, y: 300, label: 'E', terminal: true },
      { x: 410, y: 800, label: 'F' },
      { x: 770, y: 520, terminal: true },
    ],
  },
};

export const planParts = ['button', 'terminal', 'door', 'entrance', 'artifact'] as const;
