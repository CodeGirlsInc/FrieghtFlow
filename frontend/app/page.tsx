import LandingNav from "../components/landing/landing-nav";
import Hero from "../components/landing/hero";
import HowItWorks from "../components/landing/how-it-works";
import Audiences from "../components/landing/audiences";
import Trust from "../components/landing/trust";
import FinalCta from "../components/landing/final-cta";
import LandingFooter from "../components/landing/landing-footer";

export default function HomePage() {
  return (
    <>
      <style>{`
        @keyframes route-dash {
          to { stroke-dashoffset: -40; }
        }
        @keyframes fade-up {
          from { opacity: 0; transform: translateY(24px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes pulse-dot {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: 0.5; transform: scale(1.5); }
        }
        .fade-up { animation: fade-up 0.7s ease forwards; }
        .fade-up-1 { animation: fade-up 0.7s 0.1s ease both; }
        .fade-up-2 { animation: fade-up 0.7s 0.25s ease both; }
        .fade-up-3 { animation: fade-up 0.7s 0.4s ease both; }
        .route-line { animation: route-dash 1.5s linear infinite; }
        .pulse-dot { animation: pulse-dot 2s ease-in-out infinite; }
        .hero-grid {
          background-image:
            linear-gradient(rgba(255,255,255,0.04) 1px, transparent 1px),
            linear-gradient(90deg, rgba(255,255,255,0.04) 1px, transparent 1px);
          background-size: 48px 48px;
        }
        .gradient-text {
          background: linear-gradient(135deg, #ffffff 0%, #a8a8a8 100%);
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          background-clip: text;
        }
        .card-hover {
          transition: transform 0.2s ease, box-shadow 0.2s ease;
        }
        .card-hover:hover {
          transform: translateY(-4px);
          box-shadow: 0 20px 40px rgba(0,0,0,0.08);
        }
      `}</style>

      <div className="bg-background text-foreground">
        <LandingNav />
        <Hero />
        <HowItWorks />
        <Audiences />
        <Trust />
        <FinalCta />
        <LandingFooter />
      </div>
    </>
  );
}
