# Message to Kat — AMR Vaccine module

Draft for Louise to send. Plain text below the line.

---

Hi Kat,

I'm back after being ill, and I've spent this week building something I'd like your eyes on before it goes any further. There's a new **AMR Vaccine** panel on dev, above AMR Insights. It's dev-only and it only appears for pneumo and Klebsiella. The existing AMR by serotype heatmap in Summary Plots is untouched.

Two things prompted it. One, you'd asked back in July to defer the PCV serotype selector, and I'd taken that as "remove" rather than "hide" — that was my mistake and the vaccine layer disappeared from the plot entirely. Two, vaccines.watch went up and it covers similar ground, so I wanted us to have something that answers the questions they don't.

**What it does that a target census doesn't.** vaccines.watch tells you how many genomes carry each O type or K locus. Ours starts from the questions a programme actually brings: what share would this product cover, what does the next valency buy, is the product aimed at the resistant organisms or away from them, and where would it work.

Some of what came out is worth your attention.

**Pneumococcal replacement is visible in our own data.** Taking each country's own PCV introduction year from the WHO register and pooling genomes either side of it, across ten countries with enough data on both sides, PCV13 types go from 78.1% before to 54.1% after. That's a 24-point fall with non-overlapping confidence intervals. Serotypes 14, 1, 6B and 23F collapse; 12F, 15B, 35B and 15C rise to fill the gap. I know this is a well-described phenomenon, but I hadn't expected it to fall out of our data this cleanly.

**PCV13 coverage is lowest in high-income countries.** It spans 17.6 points across World Bank income groups, and the high-income group is the bottom one. That reads as exactly what you'd expect from the point above — those countries have vaccinated longest and have already replaced — but it means any single global coverage figure is close to meaningless.

**Vaccine types are currently the more resistant group in pneumo.** MDR sits at 18.4% in PCV13 types against 9.4% outside them. So PCV13 types carry 72.7% of the MDR burden while being half the population. That's an argument for vaccination reducing the resistant burden directly, and it's the opposite of the post-replacement pattern, which I think is the pre/post split showing up in a pooled figure.

**A question for you on 6E.** Our pipeline reports `6E(6B)`, meaning the 6E capsule locus expressing a 6B capsule. It was being counted as a non-vaccine type. I've changed it to count as 6B, on the grounds that a conjugate raises antibody against the expressed capsule. That moves PCV7 from 24.6% to 27.8% and PCV13 from 46.7% to 50.1%. I'd rather you confirmed that before we publish any of these numbers — if you disagree it's a one-line revert.

**For Klebsiella.** Kleb4V covers 86.4% of genomes overall and 87.3% of the carbapenem-resistant ones, which is reassuring: the product is pointed at the resistant population rather than away from it. Our figure sits close to the 83.9% published on bloodstream isolates. Adding O5 takes it to 89.6% and a hypothetical O1–O5 to 95.4%. The capsular side is much harder: K1+K2, the only candidate with published challenge data, covers 6.9% here. There are roughly 80 capsular types against a dozen O serogroups, and the valency curve shows the O-antigen curve saturating quickly while the K curve doesn't. That seems to me the quantitative case for why O-antigen is the tractable target.

**One caveat I want to be explicit about.** The Klebsiella O nomenclature changed in 2025 and the mapping from the old candidate names (O1v1, O2afg) to the new ones isn't settled — Kaptive's legacy table and the 2025 review label some rows differently. So I've computed coverage at serogroup level, which that disagreement doesn't affect. Before we report anything at subtype level I'd want to check with the Kleborate team.

Everything that comes from the literature rather than from our data has a help icon in the interface naming the source: the WHO position paper, the PCV15/20/21 compositions, the Kleb4V trial, the preclinical heptavalent, the 2025 nomenclature review, Kaptive, the World Bank income classification and the WHO introduction register. The serotype and serogroup lists all live in one file so they can be corrected without touching any of the plotting code.

Nothing has gone near production. Could you have a look on dev and tell me, first, whether the 6E decision is right, and second, whether the before/after introduction comparison is sound enough to put in front of other people? If it is, I think it's the strongest thing in the module.

Thanks,
Louise
