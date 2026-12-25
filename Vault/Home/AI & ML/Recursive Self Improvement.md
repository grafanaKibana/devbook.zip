---
topic: [AI & ML]
subtopic: []
level: ["3"]
priority: Medium
status: New
created: "2026-12-25T17:52:19.918Z"
modified: "2026-12-25T17:52:19.918Z"
---

Recursive self-improvement is a loop in which an AI system improves the process that produces its own capabilities, so each iteration starts from a stronger system than the last. The system generates a change, evaluates it and keeps it if it scores better, and the improved system then generates the next change.

Systems differ in what they may modify. Some loops tune prompts, tools or scaffolding while the weights stay fixed. Others change the model itself through its training data, training code or weights. Both exist in limited forms. Self-play, for example, trains a model on games it generated, while people still set the objective and the training procedure. The stronger claim is an open-ended loop that redesigns its own training without that direction.

Every such loop needs a signal it can measure, because it can only keep changes that the evaluator recognizes as better. The signal alone does not make gains compound, since progress also flattens when compute runs out or useful changes become harder to find.

<!-- Mock page: outline only. To flesh out:
- Mechanism: improvement loop, evaluator as the bottleneck, compounding vs diminishing returns
- Current forms: self-play, synthetic data and self-distillation, agents editing their own harness or code
- Risks: reward hacking, evaluator gaming, oversight and control as iteration speed grows
- Relation to Harness Engineering, Loop Engineering, Evaluation and Responsible AI
-->
