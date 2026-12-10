import { Squiggle } from "@/components/Deco";
import LiveOccupancy from "@/components/booking/LiveOccupancy";
import { vars } from "@/lib/css";

export function Live() {
  return (
    <div className="band band-cream">
      <section id="auslastung" className="pt-sm" aria-labelledby="live-title">
        <Squiggle kind="k" color="sage" top="3rem" left={-15} />
        <div className="wrap">
          <div className="head center">
            <span className="kicker" style={vars({ "--k": "var(--mint)" })}>Live-Auslastung</span>
            <h2 id="live-title">Wie voll ist es gerade?</h2>
            <p>Schaut vorbei, bevor ihr losgeht, oder sichert euch online einen Platz.</p>
          </div>
          <LiveOccupancy />
        </div>
      </section>
    </div>
  );
}
