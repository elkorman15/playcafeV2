// Ampel für die Auslastung (auch im Browser nutzbar).
export function level(percent: number) {
  if (percent >= 100) return { label: "Voll", color: "var(--terra)", say: "Gerade ist alles belegt. Schaut auf die nächsten Stunden oder reserviert euch einen Platz." };
  if (percent >= 80) return { label: "Fast voll", color: "#F2B48E", say: "Nur noch wenige Plätze frei. Am besten kurz reservieren." };
  if (percent >= 50) return { label: "Gut besucht", color: "var(--mustard)", say: "Es ist was los, ein Platz findet sich aber noch." };
  return { label: "Entspannt", color: "#BFD38A", say: "Viel Platz zum Spielen und Genießen. Kommt einfach vorbei!" };
}
