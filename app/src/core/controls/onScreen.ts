// What every button, field and menu on screen is in the control list, or why it isn't there.
// A test reads the screen's code and fails when something is missing here.

/** An action (or a control, or something in BY_HAND) that does the same; or the reason there is none. */
type Counterpart = { does: string } | { not: string };

const does = (id: string): Counterpart => ({ does: id });
const not = (why: string): Counterpart => ({ not: why });

const RECORDING = not("part of recording a sign, which is done by hand");
const PHRASES = not("choosing what Kazoo learns is done by hand, in Train");
const SIGN_SETS = not("making and naming sign sets is done by hand");

/** The app's methods that the screen calls. */
export const METHODS: Record<string, Counterpart> = {
  setMode: does("set_mode"),
  start: does("start"),
  showSettings: does("settings_panel"),
  showDetails: not("only shows or hides the test buttons and logs in Play"),
  toggleListening: does("kazoo_listening"),
  panic: does("stop_all"),
  tap: does("tap_tempo"),
  answerMic: does("kazoo_listening"),
  setAiKey: does("ai_key"),
  fixSigns: does("fix_signs"),
  undoSignFix: does("undo_sign_fix"),
  soundFromLogic: does("sound_source"),
  clearKazooLog: does("clear_log"),
  clearLog: does("clear_log"),
  playPart: does("play_kept_part"),
  stopPart: does("stop_part"),
  forgetPart: does("delete"),
  renamePart: does("rename_saved"),
  forgetSection: does("delete"),
  renameSection: does("rename_saved"),
  rememberPhrase: PHRASES,
  declinePhrase: PHRASES,
  forgetPhrase: PHRASES,
  useVocabulary: does("use_vocabulary"),
  deleteVocabulary: does("delete"),
  createVocabulary: SIGN_SETS,
  renameVocabulary: SIGN_SETS,
  setMainVocabulary: SIGN_SETS,
  exportVocabulary: does("files"),
  importVocabulary: does("files"),
  clearAllSigns: does("delete"),
  newSign: does("record"),
  addSynonym: does("record"),
  addModifier: does("add_modifier"),
  startRecording: does("record"),
  startModifierRecording: does("record"),
  skipRecordingStep: RECORDING,
  cancelRecording: RECORDING,
  renameSign: does("rename_sign"),
  updateSign: does("assign_sign"),
  previewNotes: not("only lets you hear the notes that are being chosen"),
  updateModifier: does("change_modifier"),
  deleteModifier: does("remove_modifier"),
  clearModifier: does("delete"),
  removeVariant: does("delete"),
  clearVariant: does("delete"),
  deleteSign: does("delete"),
  undoRemoval: not("takes back what was removed by hand, so it is by hand too"),
  dismissRemoval: not("only hides a message"),
  restoreSigns: not("replaces every sign, so it is done by hand"),
  skipFileReminder: not("only hides a reminder"),
  addSuggested: does("record"),
  printCheatSheet: not("opens the browser's print window, which needs a click"),
  startHandsTest: not("testing signs is done by hand, in front of the camera"),
  selectSign: not("only shows a sign's details"),
  ask: not("this is asking Kazoo"),
  updateApp: not("a new version is only taken before Start, by hand"),
};

/** The parts of teaching a sign around its recording (src/bandmate/training.ts). */
export const TRAINING: Record<string, Counterpart> = {
  beginFirstRun: does("start"),
  teachFirstSign: RECORDING,
  nextFirstRunStep: RECORDING,
  recordPlaying: RECORDING,
  endFirstRun: does("set_mode"),
  teachNext: RECORDING,
  closeCheck: RECORDING,
};

/** What the screen sets directly. */
export const SCREEN_STATE: Record<string, Counterpart> = {
  settingsOpen: does("settings_panel"),
  showIntents: does("show_actions"),
};

/** What the buttons in Play do. */
export const INTENTS: Record<string, Counterpart> = {
  SET_CHORD: does("set_chord"),
  CHORD_OFF: does("chord_off"),
  DRONE_TOGGLE: does("drone"),
  STOP_ALL: does("stop_all"),
  RHYTHM_TOGGLE: does("rhythm"),
  PLAY_SECTION: does("play_section"),
  LOOP_THAT: does("loop_that"),
  LOOP_LESS: does("remove_loop_layer"),
  LAYER_TOGGLE: does("mute_layer"),
};

/** Methods that only read, or connect the screen to the app. */
export const NOT_INTERACTIVE = ["suggestions", "attachView", "checkModifier", "verdict", "soundOf", "describeProgression", "handleKey", "handleKeyUp", "handleBlur", "trained", "init", "dispose"];
