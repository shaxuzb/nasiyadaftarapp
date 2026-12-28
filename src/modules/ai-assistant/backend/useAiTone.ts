import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { AI_TONES, type AiTone } from "./aiContract";

const STORAGE_KEY = "nasiya.ai.analysisTone";

/** How the summary is to be said: kept on the phone, one choice for customers and the shop. */
export function useAiTone(): [AiTone, (tone: AiTone) => void] {
  const [tone, setTone] = useState<AiTone | null>(null);
  useEffect(() => {
    let left = false;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((saved) => {
        const known = AI_TONES.find((item) => item === saved);
        // A choice made while this was being read stands.
        if (!left && known) setTone((now) => now ?? known);
      })
      .catch(() => undefined);
    return () => {
      left = true;
    };
  }, []);
  const choose = (next: AiTone) => {
    setTone(next);
    AsyncStorage.setItem(STORAGE_KEY, next).catch(() => undefined);
  };
  return [tone ?? "simple", choose];
}
