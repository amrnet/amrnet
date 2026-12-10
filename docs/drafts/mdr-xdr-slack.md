# Slack message — MDR / XDR rules per organism

Draft for Louise to send. Plain text below the line.

---

Hi all,

The MDR and XDR definitions have been drifting apart across the dashboards for a while, and Kat's March and July notes both flagged it. They're now consistent and, for the first time, written down: https://amrnet.readthedocs.io/en/development/pathogen.html#combined-resistance-definitions

There are a few decisions I'd like from you before I call any of it final.

**The definition we're using.** Magiorakos et al. 2012, the joint ECDC/CDC consensus. MDR is non-susceptibility to at least one agent in three or more antimicrobial categories; XDR is all but two or fewer categories. I did check whether anything has replaced it — a systematic review of 2,465 papers published up to August 2025 found Magiorakos is still the most-used definition by a wide margin, with no successor consensus, only a call for one. So we're on the current standard rather than a 2012 one.

On the "three or more" versus "more than three" question Kat raised in March: the paper's own abstract says three or more, which is what Natacha said at the time. One of the paper's tables does say ">3", but nothing else in the paper or in the later literature reads it that way, so I've treated it as a typo in the table and kept three or more.

**What counts as a category turned out to matter more than I expected.** For Klebsiella we report Trimethoprim, Sulfonamides and Trimethoprim-sulfamethoxazole as three separate variables, but they are one category between them — folate pathway inhibitors. Counting variables instead of categories would put a genome with a single *sul* or *dfr* marker a third of the way to MDR on one determinant. The code counts categories.

**Where each dashboard now stands**

- *E. coli*, diarrhoeagenic *E. coli*, *Shigella* + EIEC, *Salmonella* (NTS and iNTS): MDR at 3 or more of 11 categories. No XDR, except *Shigella*, which keeps its own published definition (extended-spectrum cephalosporin + fluoroquinolone + macrolide).
- *Klebsiella*: MDR at 3 or more of 10 categories, XDR at 8 or more. MDR lands around 80%. I cross-checked it against Kleborate's own independent resistance-class count and the two agree on 99.31% of genomes, which is the best evidence I have that our category mapping is right.
- Typhi and gonorrhoeae: unchanged. Both keep their own published definitions.
- *S. aureus* (dev only): MDR at 3 or more of 12 categories, **or any MRSA**. XDR at 10 or more of 12.
- *S. pneumoniae* (dev only): MDR at 3 or more of 7 classes. 11,550 of 85,069 genomes, 13.58%.

**Three things I'd like a decision on**

**1. S. aureus MDR has gone up, and I think it's now right.** Going to add XDR made me read the paper's *S. aureus* table properly, and it has a criterion we didn't have — "an MRSA is always considered MDR by virtue of being an MRSA", listed alongside the category count rather than instead of it. Adding it takes *S. aureus* MDR from 51,013 of 102,326 (49.85%) to 67,145 (65.62%). 16,132 genomes are MDR only by being MRSA; MRSA on its own is 59.03%. The figure I quoted before was an undercount. If you'd rather we used only the category count, it's a one-line change, but the paper is explicit about this one.

**2. S. aureus XDR reads 0.00%, and always will.** We have determinants for 12 of the paper's 17 *S. aureus* categories, so XDR needs 10 of 12, and the most any genome in our data reaches is 9. Over the full 17 it would need 15, so a more complete panel wouldn't change the answer. Keep it visible as an empty series, hide it, or drop it? I've left it visible so you can see what it does, but I have no strong view.

**3. The pneumococcal MDR rule is ours, not Magiorakos.** That paper covers *S. aureus*, *Enterococcus*, *Enterobacteriaceae*, *Pseudomonas* and *Acinetobacter* — not *S. pneumoniae*. So the three-or-more-classes rule there is the one we agreed in March, and the docs now say so rather than implying a source it doesn't have. If anyone knows a pneumococcal-specific published definition we should be using, I'd much rather switch to it.

**Two things I left out on purpose.** PDR — non-susceptible to every agent in every category — isn't on any dashboard, because on genome data it would be a permanently empty series rather than a finding. And I haven't implemented the *Salmonella* MDR/XDR/PDR definitions from Van Puyvelde 2023; they're written up in the code but not switched on, and I'd like to know whether you want them before I do anything with them.

**One caveat worth being explicit about.** Magiorakos is a phenotypic definition, written for susceptibility testing. We infer resistance from genome determinants, and we score only a subset of the categories, so our XDR is "possible XDR" in the literature's own terms. That's now stated on the docs page itself rather than buried.

None of this is settled. Tell me what you'd like kept, hidden, changed or removed and I'll make it so.

Louise
