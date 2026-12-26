// Each row binds a set of compatible sentence fragments to an exact digest.
// An edited digest cannot use older wording until the row is reviewed again.
const passages: Array<[string, string, string[][]]> = [
  [
    '36322843',
    'In a phase 2 trial of 233 adults with treatment-resistant depression, one psilocybin group improved by 6.6 more points on a depression scale than the control group at three weeks. The trial did not show a clear sustained response at 12 weeks.',
    [
      [
        'A phase 2 trial in 233 adults with treatment-resistant depression found',
        'In a phase 2 study of 233 adults with treatment-resistant depression, researchers found',
      ],
      [
        '6.6 points more improvement on a depression scale with one psilocybin regimen than in controls at three weeks.',
        'a 6.6-point advantage on a depression scale for one psilocybin group over controls at three weeks.',
      ],
      [
        'Sustained response at 12 weeks remained unclear.',
        'Response durability at 12 weeks remained uncertain.',
      ],
    ],
  ],
  [
    '36322843',
    'In a depression trial, 77% of participants reported adverse events across all psilocybin groups. These included headache, nausea and dizziness. Each group had reports of suicidal thoughts, suicidal behavior or self-injury.',
    [
      [
        'Across psilocybin groups in a depression trial, 77% reported adverse events',
        'In a depression trial, 77% of participants across psilocybin groups reported adverse events',
      ],
      ['including headache, nausea and dizziness.', 'such as dizziness, nausea and headache.'],
      [
        'Every group reported suicidal thoughts, suicidal behavior or self-injury.',
        'Reports in each group included suicidal thoughts, suicidal behavior or self-injury.',
      ],
    ],
  ],
  [
    '33852780',
    'In 59 people with depression, a randomized trial found no statistically significant difference between psilocybin and the SSRI escitalopram on the main depression score at six weeks. This does not establish that the treatments are equivalent.',
    [
      [
        'In a randomized trial of 59 people with depression,',
        'Among 59 people in a randomized depression trial,',
      ],
      [
        'psilocybin and escitalopram showed no significant difference in primary depression scores at six weeks.',
        'the primary depression score at six weeks did not differ significantly between psilocybin and escitalopram.',
      ],
      ['Equivalence remains unproven.', 'This does not establish equivalence.'],
    ],
  ],
  [
    '30685771',
    'The body converts psilocybin to psilocin, which activates serotonin 5-HT2A receptors. In a brain imaging study of eight volunteers, greater receptor binding tracked with more intense subjective effects.',
    [
      [
        'The body converts psilocybin into psilocin,',
        'In the body, psilocybin is converted to psilocin,',
      ],
      ['which activates serotonin 5-HT2A receptors.', 'which stimulates 5-HT2A serotonin receptors.'],
      [
        'Brain scans of eight volunteers linked greater receptor binding to stronger subjective effects.',
        'In eight volunteers, imaging linked stronger reported effects to greater receptor binding.',
      ],
    ],
  ],
  [
    '27909165',
    'A 51-person psilocybin trial in people with life-threatening cancer found reductions in anxiety and depressed mood. The study measured distress, not cancer progression.',
    [
      [
        'In 51 people with life-threatening cancer,',
        'Among 51 participants with life-threatening cancer,',
      ],
      [
        'a psilocybin trial found less anxiety and depressed mood.',
        'a psilocybin study found reductions in anxiety and depressed mood.',
      ],
      [
        'Researchers measured distress and did not track cancer progression.',
        'The trial assessed distress and left cancer progression unexamined.',
      ],
    ],
  ],
  [
    '27909165',
    'About 80% of participants in a psilocybin study of cancer-related distress still showed meaningful improvements in mood and anxiety at six months. Both groups had crossed over, limiting long-term comparisons.',
    [
      [
        'Six months into follow-up in a psilocybin trial for cancer-related distress,',
        'At six months in a psilocybin study of cancer-related distress,',
      ],
      [
        'about 80% still showed meaningful improvement in mood and anxiety.',
        'roughly 80% retained meaningful gains in mood and anxiety.',
      ],
      [
        'Crossover in both groups limited long-term comparisons.',
        'Both groups had switched treatments, limiting long-term comparisons.',
      ],
    ],
  ],
  [
    '36001306',
    'In a trial for alcohol use disorder, participants reported heavy drinking on 9.7% of days with psilocybin versus 23.6% with an active placebo over 32 weeks. Both groups received psychotherapy.',
    [
      [
        'During 32 weeks of an alcohol use disorder trial,',
        'Over 32 weeks in an alcohol use disorder study,',
      ],
      [
        'participants reported heavy drinking on 9.7% of days with psilocybin and 23.6% with active placebo.',
        'heavy drinking was reported on 9.7% of days with psilocybin versus 23.6% with active placebo.',
      ],
      ['Both groups received psychotherapy.', 'Psychotherapy accompanied both treatments.'],
    ],
  ],
  [
    '40144690',
    'A small randomized trial after alcohol withdrawal treatment found no significant difference in abstinence or average drinking between psilocybin and placebo at four weeks or six months. Both groups received brief psychotherapy.',
    [
      [
        'After alcohol withdrawal treatment, a small randomized trial',
        'A small randomized study following alcohol withdrawal treatment',
      ],
      [
        'found no significant difference between psilocybin and placebo in abstinence or average drinking',
        'found that abstinence and average drinking did not differ significantly between psilocybin and placebo',
      ],
      ['at four weeks or six months.', 'at either four weeks or six months.'],
      ['Both groups received brief psychotherapy.', 'Both groups had brief psychotherapy.'],
    ],
  ],
  [
    '37291890',
    'Some survey respondents described weaker psilocybin effects while taking SSRI or SNRI antidepressants. The survey measured expectations and experiences, so it cannot determine whether a medication combination is safe.',
    [
      ['Some people surveyed reported', 'Some survey respondents described'],
      [
        'weaker psilocybin effects while taking SSRI or SNRI antidepressants.',
        'less intense psilocybin effects with SSRI or SNRI antidepressants.',
      ],
      [
        'Their experiences cannot establish whether these combinations are safe.',
        'The survey cannot determine the safety of combining these substances.',
      ],
    ],
  ],
  [
    '40937732',
    'A review including psilocybin studies found inconsistent evidence that antidepressants dampen psychedelic effects. Stopping an antidepressant can cause withdrawal symptoms or worsen depression.',
    [
      ['A review that included psilocybin research', 'A review covering studies of psilocybin'],
      [
        'found mixed evidence that antidepressants weaken psychedelic effects.',
        'found inconsistent evidence that antidepressants reduce psychedelic effects.',
      ],
      [
        'Stopping antidepressants can cause withdrawal symptoms or worsen depression.',
        'Discontinuing an antidepressant can worsen depression or cause withdrawal symptoms.',
      ],
    ],
  ],
  [
    '41177271',
    'Reports of manic symptoms and disrupted sleep raise concerns about psilocybin in bipolar disorder. The small studies available leave safety and effectiveness uncertain.',
    [
      [
        'Reports of manic symptoms and sleep disruption',
        'Reports of disturbed sleep and manic symptoms',
      ],
      [
        'raise concerns about psilocybin in bipolar disorder.',
        'raise questions about the safety of psilocybin in bipolar disorder.',
      ],
      [
        'Small studies leave both safety and effectiveness uncertain.',
        'The available studies are too small to settle safety or effectiveness.',
      ],
    ],
  ],
  [
    '42538465',
    'Psilocybin temporarily raised blood pressure in supervised studies. Health screening and close monitoring limit how well these results predict risk in people with cardiovascular disease.',
    [
      [
        'Supervised studies found temporary blood pressure increases with psilocybin.',
        'Psilocybin briefly raised blood pressure in supervised studies.',
      ],
      ['Screening and close monitoring', 'Health screening and careful monitoring'],
      [
        'limit how well these findings predict risk in cardiovascular disease.',
        'complicate risk estimates for people with cardiovascular disease.',
      ],
    ],
  ],
  [
    '37709999',
    'A phase 3 trial of 104 people with moderate to severe post-traumatic stress disorder (PTSD) found a 23.7-point average drop in symptom scores with MDMA and therapy, compared with 14.8 points with placebo and the same therapy.',
    [
      [
        'In a phase 3 trial of 104 people with moderate to severe PTSD,',
        'Among 104 phase 3 trial participants with moderate to severe PTSD,',
      ],
      [
        'symptom scores fell by an average of 23.7 points with MDMA plus therapy',
        'the average symptom score decreased 23.7 points with MDMA and therapy',
      ],
      [
        'versus 14.8 with placebo and the same therapy.',
        'compared with 14.8 points with placebo plus identical therapy.',
      ],
    ],
  ],
  [
    '37709999',
    'In a phase 3 PTSD trial, participants receiving MDMA plus therapy reported a greater reduction in difficulties with daily functioning than those receiving placebo plus therapy.',
    [
      ['In a phase 3 PTSD trial,', 'In a phase 3 study of PTSD,'],
      [
        'participants receiving MDMA and therapy reported',
        'people receiving MDMA alongside therapy reported',
      ],
      [
        'greater improvement in daily functioning than those receiving placebo and therapy.',
        'a larger drop in daily difficulties than participants receiving placebo with therapy.',
      ],
    ],
  ],
  [
    '37709999',
    'In the phase 3 PTSD trial, 5 of 53 people in the MDMA group and 2 of 51 in the placebo group experienced a severe adverse event during treatment. These counts alone cannot establish causality.',
    [
      [
        'In a phase 3 PTSD trial, severe adverse events during treatment affected',
        'During treatment in a phase 3 PTSD trial, severe adverse events affected',
      ],
      [
        '5 of 53 MDMA recipients and 2 of 51 placebo recipients.',
        '5 of 53 in the MDMA group and 2 of 51 in the placebo group.',
      ],
      ['The counts cannot establish cause.', 'These numbers alone cannot show causation.'],
    ],
  ],
  [
    'fda-mdma-2024',
    'In its August 2024 letter on MDMA for PTSD, the FDA declined to approve the application as submitted. It raised concerns about incomplete reporting of adverse events and participants being able to guess their treatment group.',
    [
      [
        'In August 2024, the FDA declined to approve the MDMA application for PTSD as submitted.',
        'The FDA declined to approve the submitted MDMA application for PTSD in August 2024.',
      ],
      [
        'It raised concerns about incomplete adverse event reporting',
        'The agency cited concerns about incomplete reporting of adverse events',
      ],
      [
        'and whether participants could guess their treatment group.',
        'and participants’ ability to guess their assigned group.',
      ],
    ],
  ],
  [
    '22574166',
    'MDMA promotes release of serotonin and norepinephrine through their transporters. A study in cells and 16 volunteers linked both signaling systems to its effects.',
    [
      [
        'MDMA promotes the release of serotonin and norepinephrine',
        'MDMA stimulates serotonin and norepinephrine release',
      ],
      ['through their transporters.', 'via the transporters for these neurotransmitters.'],
      [
        'Research in cells and 16 volunteers linked both signaling systems to its effects.',
        'A study of cells and 16 volunteers implicated both systems in MDMA’s effects.',
      ],
    ],
  ],
  [
    '22574166',
    'Researchers observed increases in blood pressure and heart rate with MDMA in a controlled study of healthy volunteers.',
    [
      [
        'A controlled study in healthy volunteers',
        'A controlled experiment involving healthy volunteers',
      ],
      [
        'found increases in blood pressure and heart rate with MDMA.',
        'recorded increases in heart rate and blood pressure with MDMA.',
      ],
    ],
  ],
  [
    '21570786',
    'A case series linked MDMA taken with moclobemide, a monoamine oxidase inhibitor (MAOI), to four deaths from serotonin toxicity. Some cases involved severe overheating.',
    [
      [
        'A case series linked four deaths from serotonin toxicity',
        'Researchers linked four deaths from serotonin toxicity in a case series',
      ],
      [
        'to MDMA taken with moclobemide, a monoamine oxidase inhibitor (MAOI).',
        'to combined use of MDMA and the monoamine oxidase inhibitor (MAOI) moclobemide.',
      ],
      ['Some cases involved severe overheating.', 'Severe overheating occurred in some cases.'],
    ],
  ],
  [
    '35401275',
    'MDMA belongs to a group called entactogens. Researchers use this term to describe substances that can promote feelings of social connection and introspection.',
    [
      [
        'Researchers classify MDMA as an entactogen.',
        'MDMA belongs to a class of substances called entactogens.',
      ],
      [
        'The term describes substances that can encourage',
        'This term refers to substances that can promote',
      ],
      [
        'introspection and feelings of social connection.',
        'a sense of social connection and introspection.',
      ],
    ],
  ],
  [
    '23982301',
    'Ketamine blocks NMDA receptors, which normally respond to the neurotransmitter glutamate. Researchers have studied how this mechanism might relate to rapid changes in depression symptoms.',
    [
      ['Ketamine blocks NMDA receptors,', 'Ketamine inhibits NMDA receptors,'],
      [
        'which normally respond to the neurotransmitter glutamate.',
        'which usually respond to glutamate, a neurotransmitter.',
      ],
      [
        'Researchers have studied how this might relate to rapid changes in depression symptoms.',
        'Studies have explored whether this helps explain rapid changes in depression symptoms.',
      ],
    ],
  ],
  [
    '23982301',
    'In a 73-person depression trial, 64% of people receiving ketamine met the response criterion after 24 hours, compared with 28% receiving midazolam. This short-term finding leaves the duration of any benefit uncertain.',
    [
      ['In a depression trial involving 73 people,', 'In a 73-person depression trial,'],
      [
        '64% responded to ketamine and 28% to midazolam at 24 hours.',
        'response rates at 24 hours were 64% for ketamine and 28% for midazolam.',
      ],
      [
        'The duration of any benefit remains unclear.',
        'The study leaves the durability of any benefit uncertain.',
      ],
    ],
  ],
  [
    '37224232',
    'In an open-label trial for treatment-resistant depression without psychosis, 55.4% responded to ketamine and 41.2% to electroconvulsive therapy. Ketamine met the trial’s threshold for noninferiority. The trial was designed to test whether ketamine was acceptably close to the comparator.',
    [
      [
        'In an open-label trial for treatment-resistant depression without psychosis,',
        'In an unblinded study of treatment-resistant depression without psychosis,',
      ],
      [
        '55.4% responded to ketamine and 41.2% to electroconvulsive therapy.',
        'response rates were 55.4% for ketamine and 41.2% for electroconvulsive therapy.',
      ],
      [
        'Ketamine met the study’s noninferiority threshold.',
        'Ketamine met the trial’s criterion for noninferiority.',
      ],
    ],
  ],
  [
    '37224232',
    'Researchers in a depression trial comparing ketamine with electroconvulsive therapy reported dissociation in the ketamine group.',
    [
      [
        'In a depression trial comparing ketamine with electroconvulsive therapy,',
        'In a study comparing electroconvulsive therapy and ketamine for depression,',
      ],
      [
        'researchers reported dissociation in the ketamine group.',
        'investigators observed dissociation among participants who received ketamine.',
      ],
    ],
  ],
  [
    'fda-ketalar-2025',
    'The 2025 FDA label for Ketalar, an injectable form of ketamine, lists anesthesia indications. Treatment of depression falls outside those labeled uses.',
    [
      [
        'The FDA’s 2025 label for Ketalar, an injectable form of ketamine,',
        'The 2025 FDA label for injectable ketamine (Ketalar)',
      ],
      ['lists uses for anesthesia.', 'includes indications for anesthesia.'],
      [
        'Depression treatment falls outside those indications.',
        'The label does not include treatment for depression.',
      ],
    ],
  ],
  [
    'fda-ketalar-2025',
    'The FDA label contraindicates Ketalar when a substantial rise in blood pressure could pose a serious hazard. Combining ketamine with opioids, benzodiazepines or other sedatives can dangerously suppress breathing.',
    [
      [
        'The FDA contraindicates Ketalar when a large blood pressure increase could pose serious danger.',
        'The FDA label contraindicates Ketalar if a substantial blood pressure rise could pose serious risk.',
      ],
      [
        'Combining ketamine with opioids, benzodiazepines or other sedatives',
        'Ketamine taken with benzodiazepines, opioids or other sedatives',
      ],
      ['can dangerously suppress breathing.', 'can slow breathing to dangerous levels.'],
    ],
  ],
  [
    'fda-spravato-2026',
    'The FDA lists treatment-resistant depression in adults as an indication for Spravato, an esketamine nasal spray. Its label permits use alone or with an oral antidepressant for this indication.',
    [
      [
        'The FDA lists Spravato, an esketamine nasal spray,',
        'The FDA label lists Spravato (esketamine nasal spray)',
      ],
      [
        'for adults with treatment-resistant depression.',
        'for treatment-resistant depression in adults.',
      ],
      [
        'For this indication, the label permits use alone or with an oral antidepressant.',
        'The label allows use alone or alongside an oral antidepressant for this condition.',
      ],
    ],
  ],
  [
    'fda-spravato-2026',
    'The FDA requires monitoring in a certified setting for Spravato (esketamine) because of risks including sedation, dissociation, slowed breathing and misuse.',
    [
      [
        'The FDA requires monitoring in a certified setting',
        'The FDA requires monitoring at a certified site',
      ],
      [
        'for people receiving Spravato (esketamine).',
        'for patients receiving esketamine nasal spray (Spravato).',
      ],
      [
        'Risks include sedation, dissociation, slowed breathing and misuse.',
        'Potential harms include slowed breathing, sedation, misuse and dissociation.',
      ],
    ],
  ],
  [
    '34251464',
    'Combining a monoamine oxidase inhibitor (MAOI) with a drug that increases available serotonin can cause dangerous serotonin toxicity. High fever, muscle rigidity or seizures require emergency medical attention.',
    [
      [
        'Combining a monoamine oxidase inhibitor (MAOI) with a serotonin-raising drug',
        'Taking a serotonin-raising drug with a monoamine oxidase inhibitor (MAOI)',
      ],
      ['can cause dangerous serotonin toxicity.', 'can lead to dangerous serotonin toxicity.'],
      [
        'High fever, muscle rigidity or seizures require emergency medical attention.',
        'Seizures, high fever or muscle rigidity require emergency medical care.',
      ],
    ],
  ],
  [
    '40906494',
    'A phase 2b trial of the LSD formulation MM120 enrolled 198 adults with generalized anxiety disorder. At four weeks, two of four active groups improved more than placebo on the anxiety scale. The other two comparisons were inconclusive.',
    [
      [
        'In a phase 2b MM120 (LSD) trial involving 198 adults with generalized anxiety disorder,',
        'Among 198 adults with generalized anxiety disorder in a phase 2b LSD (MM120) trial,',
      ],
      [
        'two active groups showed greater anxiety improvement than placebo at four weeks.',
        'two groups improved more than placebo on anxiety scores at four weeks.',
      ],
      ['Two other comparisons were inconclusive.', 'The other two comparisons remained unclear.'],
    ],
  ],
  [
    '40906494',
    'Common adverse effects in an LSD trial for generalized anxiety disorder included visual distortions, nausea and headache.',
    [
      [
        'In an LSD trial for generalized anxiety disorder,',
        'In a study of LSD for generalized anxiety disorder,',
      ],
      [
        'common adverse effects included visual distortions, nausea and headache.',
        'headache, nausea and visual distortions were common adverse effects.',
      ],
    ],
  ],
  [
    '36266118',
    'A 42-person trial of LSD-assisted therapy included patients with and without life-threatening illness. Anxiety scores improved through 16 weeks, but persistent effects complicated comparisons after the groups switched treatments.',
    [
      [
        'A 42-person LSD-assisted therapy study found',
        'A trial of LSD-assisted therapy in 42 people found',
      ],
      [
        'improved anxiety scores through 16 weeks in a sample including people with and without life-threatening illness.',
        'anxiety improvement through 16 weeks in a group including people with and without life-threatening illness.',
      ],
      [
        'Lingering effects complicated comparisons after crossover.',
        'Persistent effects made post-crossover comparisons difficult.',
      ],
    ],
  ],
  [
    '36266118',
    'One person in a 42-patient study of LSD-assisted therapy experienced a serious, temporary episode of acute anxiety attributed to the treatment.',
    [
      [
        'In a 42-person study of LSD-assisted therapy,',
        'Among 42 participants in an LSD-assisted therapy trial,',
      ],
      [
        'one person experienced a serious but temporary episode of acute anxiety',
        'one patient had a serious, temporary episode of acute anxiety',
      ],
      ['attributed to the treatment.', 'that investigators attributed to treatment.'],
    ],
  ],
  [
    '30355445',
    'A brain imaging study of 24 volunteers found that blocking the serotonin 5-HT2A receptor prevented LSD-related changes in brain connectivity and perception.',
    [
      ['A brain imaging study of 24 volunteers found that', 'Brain scans of 24 volunteers showed that'],
      ['blocking the serotonin 5-HT2A receptor', 'blocking 5-HT2A serotonin receptors'],
      [
        'prevented LSD-related changes in perception and brain connectivity.',
        'prevented changes in brain connectivity and perception associated with LSD.',
      ],
    ],
  ],
  [
    '34515824',
    'Across four controlled LSD studies in 83 healthy participants, some developed rapid heart rates or elevated body temperature. Six reported brief flashbacks.',
    [
      [
        'Across four controlled studies of LSD in 83 healthy people,',
        'In four controlled LSD studies involving 83 healthy volunteers,',
      ],
      [
        'some participants experienced a rapid heartbeat or elevated temperature.',
        'some developed higher body temperatures or rapid heart rates.',
      ],
      ['Six reported brief flashbacks.', 'Six people described short-lived flashbacks.'],
    ],
  ],
  [
    '33620733',
    'In a monitored study of 14 people, ibogaine lengthened the QTc interval, a measure of the heart’s electrical recovery. Seven exceeded 500 milliseconds. This change can precede a dangerous abnormal heart rhythm.',
    [
      [
        'In a monitored study of 14 people, ibogaine prolonged QTc,',
        'Among 14 monitored participants, ibogaine lengthened QTc,',
      ],
      ['a measure of cardiac electrical recovery.', 'a measure of the heart’s electrical recovery.'],
      ['Seven exceeded 500 milliseconds,', 'Seven had QTc values above 500 milliseconds,'],
      [
        'a change that can precede dangerous heart rhythms.',
        'which can signal a risk of dangerous heart rhythms.',
      ],
    ],
  ],
  [
    '33620733',
    'All 14 participants in a small ibogaine safety study temporarily lost enough coordination to need help walking. The researchers also observed abnormally slow heart rates.',
    [
      ['All 14 people in an ibogaine safety study', 'All 14 participants in a study of ibogaine safety'],
      [
        'temporarily needed help walking because of impaired coordination.',
        'temporarily lost enough coordination to need assistance walking.',
      ],
      [
        'Investigators also observed abnormally slow heart rates.',
        'Researchers also recorded unusually slow heart rates.',
      ],
    ],
  ],
  [
    '28541119',
    'In an uncontrolled study of 30 people with opioid dependence, withdrawal scores decreased after ibogaine. At one month, 15 reported no opioid use. Without a control group, the study cannot establish that ibogaine caused either outcome.',
    [
      [
        'Among 30 people with opioid dependence, withdrawal scores fell after ibogaine',
        'In 30 participants with opioid dependence, withdrawal scores declined following ibogaine',
      ],
      ['and 15 reported no opioid use at one month.', 'and 15 reported no opioid use a month later.'],
      [
        'Without controls, neither outcome establishes causation.',
        'The lack of a control group prevents causal conclusions.',
      ],
    ],
  ],
  [
    '37937505',
    'Ibogaine and its main breakdown product, noribogaine, act on several receptor systems. Which pathways might affect substance use remains uncertain.',
    [
      [
        'Ibogaine and noribogaine, its main breakdown product,',
        'Ibogaine and its main metabolite, noribogaine,',
      ],
      ['act on several receptor systems.', 'affect multiple receptor systems.'],
      [
        'Which pathways might influence substance use remains unclear.',
        'Researchers remain uncertain which pathways may affect substance use.',
      ],
    ],
  ],
  [
    '41699126',
    'In a phase 2a trial of 34 adults with major depression, DMT with psychological support reduced depression scores by 7.35 points more than placebo with support at two weeks. Follow-up beyond that point lacked a blinded placebo comparison.',
    [
      [
        'In a phase 2a trial with psychological support for 34 adults with major depression,',
        'Among 34 adults with major depression receiving psychological support in a phase 2a trial,',
      ],
      [
        'depression scores improved 7.35 points more with DMT than placebo at two weeks.',
        'DMT reduced depression scores 7.35 points more than placebo at two weeks.',
      ],
      ['Blinded placebo comparisons ended then.', 'Later follow-up lacked blinded placebo comparisons.'],
    ],
  ],
  [
    '41699126',
    'People in a small DMT depression trial reported nausea, short-lived anxiety and discomfort at the infusion site. The trial was too small to estimate uncommon risks reliably.',
    [
      [
        'A small DMT depression trial recorded',
        'Participants in a small DMT trial for depression reported',
      ],
      [
        'nausea, brief anxiety and discomfort at the infusion site.',
        'short-lived anxiety, nausea and infusion-site discomfort.',
      ],
      [
        'The study was too small to assess uncommon risks reliably.',
        'The sample size hindered reliable estimates of uncommon harms.',
      ],
    ],
  ],
  [
    '8297216',
    'In a controlled study of 11 volunteers, DMT increased heart rate, blood pressure and body temperature. This small, selected sample limits generalization.',
    [
      ['In a controlled study of 11 volunteers,', 'In a controlled experiment involving 11 volunteers,'],
      [
        'DMT raised heart rate, blood pressure and body temperature.',
        'DMT increased blood pressure, body temperature and heart rate.',
      ],
      [
        'The small, selected sample limits generalization.',
        'The small, selected group makes broader conclusions difficult.',
      ],
    ],
  ],
  [
    '39254764',
    'N,N-dimethyltryptamine (DMT) acts at several serotonin receptors, including 5-HT2A. These receptors may help explain changes in perception and mood.',
    [
      ['N,N-dimethyltryptamine (DMT) acts on', 'DMT, short for N,N-dimethyltryptamine, acts at'],
      [
        'several serotonin receptors, including 5-HT2A.',
        'multiple serotonin receptors, among them 5-HT2A.',
      ],
      [
        'These receptors may help explain changes in mood and perception.',
        'These receptors could partly explain shifts in perception and mood.',
      ],
    ],
  ],
  [
    '39254764',
    'Ayahuasca contains DMT and other active substances, including monoamine oxidase inhibitors (MAOIs). These compounds change how the body processes DMT, so studies of isolated DMT cannot be directly applied to ayahuasca.',
    [
      [
        'Ayahuasca contains DMT and other active substances, including',
        'Ayahuasca combines DMT with other active compounds such as',
      ],
      [
        'monoamine oxidase inhibitors (MAOIs), which alter how the body processes DMT.',
        'monoamine oxidase inhibitors (MAOIs) that change DMT metabolism.',
      ],
      [
        'Studies of DMT alone cannot directly predict ayahuasca’s effects.',
        'Findings on isolated DMT cannot be applied directly to ayahuasca.',
      ],
    ],
  ],
  [
    '39349427',
    'A controlled study in 16 healthy volunteers linked mescaline’s immediate effects to activation of serotonin 5-HT2A receptors. This experiment tested pharmacology rather than treatment of a mental health condition.',
    [
      [
        'A controlled study of 16 healthy volunteers linked',
        'In 16 healthy volunteers, a controlled study linked',
      ],
      [
        'mescaline’s immediate effects to activation of serotonin 5-HT2A receptors.',
        'the acute effects of mescaline to activation of 5-HT2A serotonin receptors.',
      ],
      [
        'The study examined pharmacology and did not test psychiatric treatment.',
        'The experiment assessed pharmacology without testing mental health treatment.',
      ],
    ],
  ],
  [
    '39349427',
    'Mescaline increased heart rate and blood pressure in a small controlled study. Researchers also recorded nausea and vomiting.',
    [
      ['A small controlled study found that mescaline', 'In a small controlled study, mescaline'],
      ['increased heart rate and blood pressure.', 'raised blood pressure and heart rate.'],
      [
        'Investigators also recorded nausea and vomiting.',
        'Researchers also observed vomiting and nausea.',
      ],
    ],
  ],
  [
    '33860184',
    'A survey of 452 adults asked about depression, anxiety, PTSD and substance use after mescaline experiences. Many reported feeling better. A retrospective survey with no comparison group cannot establish treatment effectiveness.',
    [
      [
        'A retrospective survey of 452 adults after mescaline experiences asked about',
        'A survey of 452 adults looking back on mescaline experiences covered',
      ],
      ['depression, anxiety, PTSD and substance use.', 'PTSD, depression, substance use and anxiety.'],
      [
        'Many reported improvement, but without a comparison group the survey cannot establish effectiveness.',
        'Many reported feeling better, but the uncontrolled survey cannot establish treatment effectiveness.',
      ],
    ],
  ],
  [
    '39587436',
    'A pooled analysis of two mescaline studies in 48 healthy volunteers found that nausea limited tolerability. Some participants reported flashbacks. The studies focused on short-term effects.',
    [
      [
        'Across two mescaline studies involving 48 healthy volunteers,',
        'In a pooled analysis of two mescaline studies with 48 healthy volunteers,',
      ],
      [
        'nausea limited tolerability and some reported flashbacks.',
        'nausea limited tolerability and some participants described flashbacks.',
      ],
      ['Both studies focused on short-term effects.', 'The research focused on short-term effects.'],
    ],
  ],
  [
    '39080236',
    'Psilocybin is a tryptamine, LSD an ergoline and mescaline a phenethylamine. All three are classic psychedelics that act on serotonin 5-HT2A receptors.',
    [
      [
        'Psilocybin is a tryptamine, LSD an ergoline and mescaline a phenethylamine.',
        'LSD is an ergoline, mescaline a phenethylamine and psilocybin a tryptamine.',
      ],
      ['Each is a classic psychedelic', 'Each substance is a classic psychedelic'],
      ['that acts on serotonin 5-HT2A receptors.', 'that acts at 5-HT2A serotonin receptors.'],
    ],
  ],
  [
    '39080236',
    'A review of classic psychedelics including psilocybin, LSD and mescaline identifies persistent anxiety, dissociation and flashbacks as possible psychological harms.',
    [
      [
        'A review of classic psychedelics, including psilocybin, LSD and mescaline,',
        'A review covering classic psychedelics such as LSD, mescaline and psilocybin',
      ],
      [
        'identified persistent anxiety, dissociation and flashbacks',
        'listed dissociation, flashbacks and persistent anxiety',
      ],
      ['as possible psychological harms.', 'among potential psychological risks.'],
    ],
  ],
  [
    '32896230',
    'Ayahuasca is a plant preparation with roots in Indigenous Amazonian traditions. An analysis of 102 samples found that concentrations of active compounds varied.',
    [
      [
        'Ayahuasca is a plant preparation rooted in Indigenous Amazonian traditions.',
        'Ayahuasca has a history as a botanical preparation in Indigenous Amazonian communities.',
      ],
      [
        'Chemical analysis of 102 samples showed that concentrations of active compounds varied.',
        'Researchers measured varying concentrations of active compounds across 102 samples.',
      ],
    ],
  ],
  [
    '29903051',
    'In a randomized trial of 29 people with treatment-resistant depression, 64% in the ayahuasca group and 27% in the placebo group met the response criterion at one week. The study did not establish lasting benefit.',
    [
      [
        'In a trial of 29 people with treatment-resistant depression,',
        'A randomized study of 29 people with treatment-resistant depression found that',
      ],
      [
        '64% of the ayahuasca group and 27% of the placebo group met the study’s response threshold at one week.',
        'the one-week response rate was 64% with ayahuasca and 27% with placebo.',
      ],
      ['Longer-term benefits remain uncertain.', 'The short study did not establish lasting benefit.'],
    ],
  ],
  [
    '29903051',
    'In the 29-person ayahuasca trial for treatment-resistant depression, the groups did not differ significantly in remission at seven days. A response can mean improvement without remission.',
    [
      [
        'In a 29-person trial of ayahuasca for treatment-resistant depression,',
        'In a placebo-controlled ayahuasca trial involving 29 people with treatment-resistant depression,',
      ],
      [
        'the difference in remission rates at day seven was not statistically significant.',
        'researchers found no statistically significant difference in remission after one week.',
      ],
      ['Symptoms can improve without reaching remission.'],
    ],
  ],
  [
    '32638916',
    'In ayahuasca, monoamine oxidase inhibitors (MAOIs) can slow the breakdown of DMT. A review of 16 papers found too little evidence to establish whether the compounds have synergistic effects.',
    [
      [
        'In ayahuasca, monoamine oxidase inhibitors (MAOIs) can slow DMT breakdown.',
        'Ayahuasca can contain monoamine oxidase inhibitors (MAOIs) that slow the breakdown of DMT.',
      ],
      [
        'A review of 16 papers could not establish whether the compounds act synergistically.',
        'A review of 16 papers left it unclear whether the combined effect exceeds the sum of the individual effects.',
      ],
    ],
  ],
  [
    '35301934',
    'A review of controlled ayahuasca trials identified nausea, vomiting, headaches and temporary cardiovascular changes among common side effects. These small studies cannot rule out rare harms.',
    [
      [
        'A review of controlled ayahuasca trials identified',
        'In controlled ayahuasca studies, a safety review listed',
      ],
      [
        'nausea, vomiting, headache and temporary cardiovascular changes among common side effects.',
        'headache, nausea, vomiting and temporary cardiovascular changes among common adverse events.',
      ],
      ['The studies were too small to rule out rare harms.'],
    ],
  ],
  [
    '9924842',
    'A paper on drug interactions warns that ayahuasca and SSRI antidepressants together could cause severe serotonin toxicity. The paper gives no estimate of its frequency.',
    [
      ['A paper on drug interactions warns that', 'An analysis of potential interactions cautions that'],
      [
        'combining ayahuasca with an SSRI antidepressant could cause severe serotonin toxicity.',
        'ayahuasca and SSRI antidepressants together may lead to severe serotonin toxicity.',
      ],
      ['The authors did not estimate the frequency of this interaction.'],
    ],
  ],
  [
    '42838215',
    '5-MeO-DMT and N,N-DMT are different tryptamines. A systematic review found differences in receptor activity, how the body handles them and the experiences people report.',
    [
      [
        '5-MeO-DMT and N,N-DMT are distinct tryptamines.',
        'N,N-DMT and 5-MeO-DMT are different tryptamine compounds.',
      ],
      [
        'A systematic review found differences in receptor activity, processing in the body and reported experiences.',
        'A review found that they differ in receptor activity, how the body handles them and the experiences people describe.',
      ],
    ],
  ],
  [
    '41879760',
    'In a phase 2b trial of 81 adults with treatment-resistant depression, scores at day eight improved by 15.5 points more with GH001, a 5-MeO-DMT formulation, than with placebo. Only the first week was placebo-controlled.',
    [
      [
        'In a phase 2b trial of 81 adults with treatment-resistant depression,',
        'In a randomized phase 2b study of 81 adults with treatment-resistant depression,',
      ],
      [
        'depression scores improved by 15.5 points more with GH001 (5-MeO-DMT) than with placebo by day eight.',
        'the day-eight improvement in depression scores was 15.5 points greater with GH001 (5-MeO-DMT) than with placebo.',
      ],
      ['The placebo comparison lasted one week.', 'Only the first week was placebo-controlled.'],
    ],
  ],
  [
    '42931733',
    'A phase 2b trial in 193 adults with treatment-resistant depression found greater improvement at day 29 in two 5-MeO-DMT groups than in a lower-exposure comparison group. All three groups received psychological support and 5-MeO-DMT.',
    [
      [
        'In a 193-person trial of 5-MeO-DMT for treatment-resistant depression,',
        'In a trial involving 193 adults with treatment-resistant depression,',
      ],
      [
        'two 5-MeO-DMT groups showed greater improvement at day 29 than a group receiving less of the same drug.',
        'depression scores at day 29 improved more in two 5-MeO-DMT groups than in a group receiving less of the same drug.',
      ],
      ['All three groups received psychological support.'],
    ],
  ],
  [
    '42931733',
    'In a trial of 193 adults with treatment-resistant depression, 73% to 85% of participants across the three 5-MeO-DMT groups reported adverse events. Most events were mild or moderate, and all groups received the drug.',
    [
      [
        'In a 193-person trial of 5-MeO-DMT for treatment-resistant depression,',
        'In a 5-MeO-DMT trial involving 193 adults with treatment-resistant depression,',
      ],
      [
        'adverse event rates ranged from 73% to 85% across the three groups.',
        '73% to 85% of participants in each group reported adverse events.',
      ],
      ['Most events were mild or moderate. Every group received the drug.'],
    ],
  ],
  [
    '35149998',
    '5-MeO-DMT activates the serotonin receptors 5-HT1A and 5-HT2A. It binds more strongly to 5-HT1A. Reported effects include changes in how people perceive sound and time.',
    [
      [
        '5-MeO-DMT activates serotonin receptors 5-HT1A and 5-HT2A,',
        'The tryptamine 5-MeO-DMT acts at 5-HT1A and 5-HT2A serotonin receptors,',
      ],
      ['with stronger binding to 5-HT1A.', 'with greater affinity for 5-HT1A.'],
      ['People have reported changes in their perception of sound and time.'],
    ],
  ],
  [
    '20942780',
    'Monoamine oxidase A inhibitors can interfere with the breakdown of 5-MeO-DMT. A pharmacology review warns of possible serotonin toxicity with this interaction.',
    [
      [
        'Monoamine oxidase A inhibitors can slow the breakdown of 5-MeO-DMT.',
        'The body can break down 5-MeO-DMT more slowly in the presence of monoamine oxidase A inhibitors.',
      ],
      [
        'A pharmacology review warns that this interaction may cause serotonin toxicity.',
        'A review identified serotonin toxicity as a possible risk of this interaction.',
      ],
    ],
  ],
  [
    'fda-spravato-2026',
    'The FDA guide lists contraindications to Spravato (esketamine) including aneurysmal vascular disease, arteriovenous malformation and a history of bleeding in the brain.',
    [
      [
        'The FDA medication guide for Spravato (esketamine) lists',
        'For Spravato (esketamine), the FDA identifies',
      ],
      [
        'aneurysmal vascular disease, arteriovenous malformation and prior bleeding in the brain as contraindications.',
        'arteriovenous malformation, a history of bleeding in the brain and aneurysmal vascular disease among the contraindications.',
      ],
    ],
  ],
  [
    '40601310',
    'A trial analysis of 378 adults with treatment-resistant depression found 5.1 and 6.8 points more improvement in depression scores at day 28 in the two esketamine groups than with placebo. The study tested nasal spray without an oral antidepressant.',
    [
      [
        'In a trial analysis of 378 adults with treatment-resistant depression,',
        'Among 378 adults included in an analysis of treatment-resistant depression,',
      ],
      [
        'depression scores improved by 5.1 and 6.8 points more in the two esketamine groups than with placebo by day 28.',
        'the two esketamine groups showed 5.1 and 6.8 points more improvement in depression scores than placebo at day 28.',
      ],
      ['The trial tested esketamine nasal spray without an oral antidepressant.'],
    ],
  ],
  [
    '40601310',
    'In a trial of esketamine nasal spray for treatment-resistant depression, common adverse events included nausea, dissociation, dizziness and headache.',
    [
      [
        'In a trial of esketamine nasal spray for treatment-resistant depression,',
        'In a study of esketamine nasal spray for treatment-resistant depression,',
      ],
      [
        'nausea, dissociation, dizziness and headache were common adverse events.',
        'common adverse events included dizziness, headache, nausea and dissociation.',
      ],
    ],
  ],
  [
    'fda-spravato-2025',
    'Esketamine is the S form of ketamine. Racemic ketamine contains both mirror-image forms. Esketamine blocks NMDA receptors, but how it improves depression remains unclear.',
    [
      [
        'Esketamine is the S form of ketamine. Racemic ketamine contains both mirror-image forms.',
        'Racemic ketamine contains two mirror-image forms. Esketamine is the S form.',
      ],
      [
        'Esketamine blocks NMDA receptors, but its antidepressant mechanism remains uncertain.',
        'Esketamine blocks NMDA receptors. How it improves depression remains unclear.',
      ],
    ],
  ],
]

export function phrasing(id: string, text: string): string[][] | undefined {
  return passages.find(([source, digest]) => id === source && text === digest)?.[2]
}
