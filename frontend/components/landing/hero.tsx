import Link from "next/link";

export default function Hero() {
  return (
    <section className="relative min-h-screen bg-[#0a0a0a] hero-grid flex flex-col items-center justify-center overflow-hidden pt-16">
      {/* Ambient glow */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-white/5 rounded-full blur-[120px] pointer-events-none" />

      {/* Route SVG decoration */}
      <div className="absolute inset-0 flex items-center justify-center opacity-20 pointer-events-none select-none">
        <svg width="900" height="500" viewBox="0 0 900 500" fill="none">
          {/* Dotted route line across continent */}
          <path
            d="M 80 280 C 200 180 400 320 520 200 C 640 80 750 240 820 220"
            stroke="white"
            strokeWidth="1.5"
            strokeDasharray="6 6"
            fill="none"
            className="route-line"
          />
          {/* Origin dot */}
          <circle
            cx="80"
            cy="280"
            r="5"
            fill="white"
            className="pulse-dot"
          />
          {/* Midpoint dot */}
          <circle cx="520" cy="200" r="3" fill="white" opacity="0.5" />
          {/* Destination dot */}
          <circle
            cx="820"
            cy="220"
            r="5"
            fill="white"
            className="pulse-dot"
            style={{ animationDelay: "1s" }}
          />
          {/* City labels */}
          <text
            x="55"
            y="304"
            fill="white"
            fontSize="11"
            opacity="0.6"
            fontFamily="monospace"
          >
            Lagos
          </text>
          <text
            x="495"
            y="218"
            fill="white"
            fontSize="11"
            opacity="0.6"
            fontFamily="monospace"
          >
            Nairobi
          </text>
          <text
            x="795"
            y="238"
            fill="white"
            fontSize="11"
            opacity="0.6"
            fontFamily="monospace"
          >
            Dubai
          </text>
        </svg>
      </div>

      {/* Content */}
      <div className="relative z-10 text-center px-6 max-w-4xl mx-auto">
        {/* Badge */}
        <div className="fade-up-1 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/8 px-4 py-1.5 text-xs text-white/70 mb-8 backdrop-blur-sm">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 pulse-dot inline-block" />
          Blockchain-verified freight
        </div>

        {/* Headline */}
        <h1 className="fade-up-2 text-5xl sm:text-6xl md:text-7xl font-black text-white leading-[1.05] tracking-tight mb-6">
          Move cargo.
          <br />
          <span className="gradient-text">Not paperwork.</span>
        </h1>

        {/* Subheadline */}
        <p className="fade-up-3 text-lg sm:text-xl text-white/55 max-w-xl mx-auto leading-relaxed mb-10">
          FreightFlow connects shippers and carriers on a transparent,
          blockchain-secured platform. Post a load, find a carrier, track
          every step — and pay only on delivery.
        </p>

        {/* CTA buttons */}
        <div className="fade-up-3 flex flex-col sm:flex-row items-center justify-center gap-3">
          <Link
            href="/register?role=shipper"
            className="group w-full sm:w-auto flex items-center justify-center gap-2 bg-white text-[#0a0a0a] font-bold px-7 py-3.5 rounded-xl hover:bg-white/90 transition-all text-sm"
          >
            Post a shipment
            <span className="group-hover:translate-x-0.5 transition-transform">
              →
            </span>
          </Link>
          <Link
            href="/register?role=carrier"
            className="group w-full sm:w-auto flex items-center justify-center gap-2 border border-white/20 text-white font-medium px-7 py-3.5 rounded-xl hover:bg-white/8 transition-all text-sm backdrop-blur-sm"
          >
            Find loads to carry
            <span className="group-hover:translate-x-0.5 transition-transform">
              →
            </span>
          </Link>
        </div>

        {/* Social proof */}
        <p className="fade-up-3 mt-8 text-xs text-white/35">
          No credit card required · Free to join · Payments released on
          delivery
        </p>
      </div>

      {/* Scroll indicator */}
      <div className="absolute bottom-10 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 opacity-40">
        <span className="text-white text-xs tracking-widest uppercase">
          Scroll
        </span>
        <div className="h-8 w-px bg-white/40" />
      </div>
    </section>
  );
}
