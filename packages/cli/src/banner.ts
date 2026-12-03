// Banner art for the Cantarella CLI, generated from the FIGlet "Standard"
// font for the large variant. The compact variant is a hand drawn small
// block font that uses only solid strokes (| _ / \) so it stays legible
// in any monospace font, including Termux at its default DPI. The
// "Framework" lines are indented so the letter F sits directly under
// the letter T of "Cantarella" (staggered layout).
// No new dependencies: the art is embedded as string constants.

export const BANNER_LINES: string[] = ["   ____            _                 _ _",
  "  / ___|__ _ _ __ | |_ __ _ _ __ ___| | | __ _",
  " | |   / _` | '_ \\| __/ _` | '__/ _ \\ | |/ _` |",
  " | |__| (_| | | | | || (_| | | |  __/ | | (_| |",
  "  \\____\\__,_|_| |_|\\__\\__,_|_|  \\___|_|_|\\__,_|",
  "                   _____                                            _",
  "                  |  ___| __ __ _ _ __ ___   _____      _____  _ __| | __",
  "                  | |_ | '__/ _` | '_ ` _ \\ / _ \\ \\ /\\ / / _ \\| '__| |/ /",
  "                  |  _|| | | (_| | | | | | |  __/\\ V  V / (_) | |  |   <",
  "                  |_|  |_|  \\__,_|_| |_| |_|\\___| \\_/\\_/ \\___/|_|  |_|\\_\\"];
export const COMPACT_BANNER_LINES: string[] = ["  _           _               _   _",
  " / \\  _   _  |_|  _  |_   _  |   |    _",
  " |   /_\\ |\\| | | /_\\ | | |_  |   |   /_\\",
  " \\_/ \\_/ | | | | \\_/ | | \\_/ |_| |_| \\_/",
  "             __                                _",
  "             |   |_   _   _    _  | |  _  |_  | |",
  "             |_  | | /_\\ |\\/| |_  |/\\ | | | | |/",
  "             |   | | \\_/ |  | \\_/  \\/ \\_/ | | | \\"];
export const GOODBYE_LINES: string[] = ["   ____                 _ ____             _",
  "  / ___| ___   ___   __| | __ ) _   _  ___| |",
  " | |  _ / _ \\ / _ \\ / _` |  _ \\| | | |/ _ \\ |",
  " | |_| | (_) | (_) | (_| | |_) | |_| |  __/_|",
  "  \\____|\\___/ \\___/ \\__,_|____/ \\__, |\\___(_)",
  "                                |___/"];
export const GOODBYE_COMPACT_LINES: string[] = ["  __              _",
  " /__  _   _   _| |_)     _  |",
  " \\_| (_) (_) (_| |_) \\/ (/_ o",
  "                     /"];

export const PLAIN_BANNER = "Cantarella Framework";

export const BANNER = BANNER_LINES.join("\n");
export const COMPACT_BANNER = COMPACT_BANNER_LINES.join("\n");
export const GOODBYE_BANNER = GOODBYE_LINES.join("\n");
export const GOODBYE_COMPACT_BANNER = GOODBYE_COMPACT_LINES.join("\n");

// Widest trimmed line of each banner variant, used for responsive selection.
export const LARGE_BANNER_WIDTH = 73;
export const COMPACT_BANNER_WIDTH = 49;
export const GOODBYE_WIDTH = 45;
export const GOODBYE_COMPACT_WIDTH = 29;

// Minimum terminal width (columns) for each variant, art width plus margin.
export const LARGE_BANNER_MIN_COLUMNS = 75;
export const COMPACT_BANNER_MIN_COLUMNS = 51;

// Pick the largest banner variant that fits the terminal width.
export function selectBanner(columns: number): string {
  if (columns >= LARGE_BANNER_MIN_COLUMNS) return BANNER;
  if (columns >= COMPACT_BANNER_MIN_COLUMNS) return COMPACT_BANNER;
  return PLAIN_BANNER;
}

export function selectGoodbyeBanner(columns: number): string {
  if (columns >= GOODBYE_WIDTH + 2) return GOODBYE_BANNER;
  if (columns >= GOODBYE_COMPACT_WIDTH + 2) return GOODBYE_COMPACT_BANNER;
  return "GoodBye!";
}

// Center a block of lines inside the terminal width. Every line gets the
// same padding, computed from the longest line, so the internal alignment
// of the art (for example the staggered Framework line) stays intact.
export function centerLines(lines: string[], columns: number): string[] {
  const width = Math.max(0, ...lines.map((line) => line.length));
  const pad = Math.max(0, Math.floor((columns - width) / 2));
  return lines.map((line) => " ".repeat(pad) + line);
}
