/** The one event the audio engine hands to the rest of the app. */
export interface NoteDetection {
  /** Seconds on the audio clock at which the attack started. */
  time: number;
  /** Seconds between the attack and the moment this event was produced. */
  delay: number;
  /** Fundamental frequency, Hz. */
  frequency: number;
  /** Nearest equal-tempered note after the tuning offset is applied. */
  midi: number;
  /** Deviation from `midi` in cents. Positive is sharp. */
  cents: number;
  /** 0..1 periodicity confidence from YIN. */
  confidence: number;
  /** RMS level of the attack. */
  level: number;
}

/** A continuous reading for the tuner, produced every analysis hop. */
export interface PitchReading {
  time: number;
  frequency: number | null;
  midi: number | null;
  cents: number | null;
  confidence: number;
  level: number;
}
