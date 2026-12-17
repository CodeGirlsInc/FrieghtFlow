import Link from "next/link";

export default function FinalCta() {
  return (
    <section className="relative py-32 px-6 bg-[#0a0a0a] overflow-hidden">
      <div className="absolute inset-0 hero-grid opacity-100" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-white/5 rounded-full blur-[100px] pointer-events-none" />

      <div className="relative z-10 mx-auto max-w-3xl text-center">
        <h2 className="text-4xl sm:text-5xl md:text-6xl font-black text-white tracking-tight mb-6 leading-tight">
          Your next shipment
          <br />
          <span className="gradient-text">starts here.</span>
        </h2>
        <p className="text-white/50 text-lg mb-10 max-w-lg mx-auto leading-relaxed">
          Join thousands of shippers and carriers who moved their operations
          to FreightFlow. Free to sign up. No contracts.
        </p>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <Link
            href="/register"
            className="group flex items-center gap-2 bg-white text-[#0a0a0a] font-bold px-8 py-4 rounded-xl hover:bg-white/90 transition-all text-sm"
          >
            Create free account
            <span className="group-hover:translate-x-0.5 transition-transform">
              →
            </span>
          </Link>
          <Link
            href="/login"
            className="text-sm text-white/60 hover:text-white transition-colors px-4 py-4"
          >
            Already have an account? Sign in
          </Link>
        </div>

        {/* Bottom trust markers */}
        <div className="mt-12 flex flex-wrap items-center justify-center gap-6 text-white/30 text-xs">
          {[
            "✓ No credit card required",
            "✓ Cancel anytime",
            "✓ Stellar blockchain secured",
            "✓ 24/7 support",
          ].map((item) => (
            <span key={item}>{item}</span>
          ))}
        </div>
      </div>
    </section>
  );
}
