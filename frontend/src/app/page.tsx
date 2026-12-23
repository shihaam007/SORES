import { ResearchFlow } from "@/components/landing/ResearchFlow";
import styles from "@/components/landing/ResearchFlow.module.css";
import { FormSection } from "@/components/landing/FormSection";
import { Hero } from "@/components/landing/Hero";
import { LandingNav } from "@/components/landing/LandingNav";
import { ResearchToolkit } from "@/components/landing/ResearchToolkit";
import { SiteFooter } from "@/components/landing/SiteFooter";

export default function Home() {
  return (
    <div className="min-h-screen">
      <LandingNav />
      <main className={styles.home + " isolate"}>
        <Hero />
        <div id="how-it-works" className="relative z-10 scroll-mt-20">
          <FormSection />
        </div>
        <ResearchToolkit />
        <ResearchFlow />
      </main>
      <SiteFooter />
    </div>
  );
}
