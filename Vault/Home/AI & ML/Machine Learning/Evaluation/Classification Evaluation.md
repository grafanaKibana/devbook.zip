---
topic: [AI & ML]
subtopic: [Machine Learning]
level: ["3"]
priority: Medium
status: In Progress
publish: true
qard-deck: "AI & ML"
qard-topic: "Machine Learning/Evaluation/Classification Evaluation"
created: "2026-02-16T22:45:34.000Z"
modified: "2026-12-25T17:52:19.918Z"
published: "2026-07-08T13:14:17.493Z"
---

Classification evaluation turns model errors into operating costs. The confusion matrix shows which mistakes occur. The threshold decides how many of each kind the system accepts. A release decision then compares models at the same constraint, such as maximizing precision while keeping recall above 0.95.

# Binary Classification

## Start with the Confusion Matrix

A binary classifier produces four counts at a chosen threshold:

| | Actual positive | Actual negative |
|---|---:|---:|
| Predicted positive | TP | FP |
| Predicted negative | FN | TN |

- `TP`: predicted positive, actually positive.
- `FP`: predicted positive, actually negative. A false alarm.
- `FN`: predicted negative, actually positive. A miss.
- `TN`: predicted negative, actually negative.

## Precision, Recall, and F1

```text
precision = TP / (TP + FP)
recall    = TP / (TP + FN)
F1        = 2 * (precision * recall) / (precision + recall)
```

- **Precision** answers how many predicted positives were correct. False positives pull it down.
- **Recall** answers how many real positives were found. False negatives pull it down.
- **F1** is their harmonic mean. It is useful as a compact comparison only when false alarms and misses deserve similar weight.

## The Threshold Moves the Cost

```mermaid
flowchart LR
  L[Low threshold] --> M[More predicted positives]
  M --> R1[Recall usually up]
  M --> P1[Precision usually down]
  H[High threshold] --> F[Fewer predicted positives]
  F --> R2[Recall usually down]
  F --> P2[Precision usually up]
```

Lowering the threshold usually finds more positives and creates more false alarms. Raising it does the reverse. The exact movement depends on the score distribution. The diagram describes the usual direction, not a guarantee for every finite sample.

## Content Moderation and Fraud Detection

In content moderation, a lower threshold catches more unsafe posts but blocks more safe ones. Fraud detection has the same mechanics with different costs: recall protects against missed fraud, while precision keeps legitimate customers out of the review queue.

## Worked Example

For 100 cases, suppose the threshold produces:

```text
TP = 32
FP = 8
TN = 50
FN = 10
```

```text
precision = 32 / (32 + 8)  = 0.80
recall    = 32 / (32 + 10) = 0.76
F1        = 2 * (0.80 * 0.76) / (0.80 + 0.76) = 0.78
```

The same scoring model can report very different metrics at two thresholds:

| Threshold | TP | FP | FN | Precision | Recall |
|---|---:|---:|---:|---:|---:|
| 0.30 | 90 | 60 | 10 | 0.60 | 0.90 |
| 0.80 | 55 | 10 | 45 | 0.85 | 0.55 |

# Multi-class Averaging

Multi-class metrics require a choice about whose errors count most:

| Method | Formula | When to Use |
| --- | --- | --- |
| **Macro** | Average the per-class metric equally | Minority classes must count as much as common classes |
| **Micro** | Aggregate TP/FP/FN globally, then compute | Overall instance-level performance matters. Frequent classes may dominate |
| **Weighted** | Average per-class metrics by support | A per-class view is wanted, but class frequency should determine influence |

Macro averaging exposes weak minority-class performance. Micro averaging emphasizes total decisions and, for single-label multi-class classification, micro precision and recall equal accuracy. Weighted averaging can still hide a bad rare class because support controls its influence. Report the per-class values whenever one class carries disproportionate risk.

# Pitfalls

**F1 hides asymmetric failures.** An F1 near 0.78 can come from high precision with weak recall or the reverse. Those systems have different queues and losses. Keep precision and recall beside F1, and use an explicit cost constraint when one error matters more.

**Comparing arbitrary thresholds.** Precision at 0.3 for one model and at 0.7 for another says little. Compare both under the same policy, for example precision at recall ≥ 0.95. PR-AUC or ROC-AUC can compare ranking across thresholds, but neither chooses the production operating point.

**Optimizing one metric without a constraint.** A spam filter can raise precision by flagging only obvious cases, leaving most spam untouched. Pushing recall alone blocks legitimate mail. The deployable objective includes both the benefit and the limit, such as maximizing recall while keeping the false-positive rate below 1%.

**Class imbalance distorts accuracy.** Always predicting "not fraud" yields 99.9% accuracy when fraud prevalence is 0.1%, with zero useful detections. Precision, recall, PR-AUC, balanced accuracy, and per-class results reveal different parts of that failure.

# Questions

> [!qard]- What is the difference between precision and recall?
> Precision is the share of flagged items that are really positive, while recall is the share of all real positives that were flagged. In fraud detection, precision tells how often a fraud flag is right, and recall tells how much of the real fraud was caught. False alarms lower precision, and misses lower recall.
>
> Suppose a model flags 40 payments as fraud. Of these, 32 really are fraud (true positives, TP) and 8 are legitimate (false positives, FP). The model also misses 10 fraudulent payments (false negatives, FN).
>
> ```text
> precision = TP / (TP + FP) = 32 / (32 + 8)  = 0.80
> recall    = TP / (TP + FN) = 32 / (32 + 10) ≈ 0.76
> ```
>
> The two are reported together because each can look good while the model is poor. Flagging only the single most obvious case can give perfect precision with very low recall, and flagging everything gives perfect recall with low precision.
>
> Both are more informative than accuracy when positives are rare. If 0.1% of payments are fraudulent, a model that never flags anything is 99.9% accurate and has zero recall.
>
> Source: [Google: Accuracy, recall, precision, and related metrics](https://developers.google.com/machine-learning/crash-course/classification/accuracy-precision-recall)

> [!qard]- How is the balance between precision and recall chosen?
> The balance is chosen by comparing the cost of a false alarm with the cost of a miss, and then setting the classifier's decision threshold to match. Recall gets priority when a miss is worse, and precision gets priority when a false alarm is worse.
>
> - **Recall first:** a safety filter for dangerous content should miss very little, even if people have to review some harmless posts.
> - **Precision first:** a system that blocks accounts automatically should rarely be wrong, because each false alarm locks out a real customer.
>
> The threshold is the score above which an item is flagged. Lowering it flags more items, which usually raises recall and lowers precision. Raising it usually does the opposite.
>
> In practice, the more important metric gets a minimum value, and the threshold is the one that gives the best result for the other metric on validation data. For example, a fraud model may have to keep recall at 0.95 or higher with the best precision possible. If people review the flagged items, their capacity also limits how many false alarms are acceptable. Different models are compared at the same minimum, because otherwise one model can look better on a metric only because its threshold is different.
>
> F1 combines both metrics into one number but treats them as equally important, so it is a poor guide when one kind of mistake costs much more than the other.
>
> Source: [Google: Accuracy, recall, precision, and related metrics](https://developers.google.com/machine-learning/crash-course/classification/accuracy-precision-recall)

# References

- [Scikit-learn: Classification metrics](https://scikit-learn.org/stable/modules/model_evaluation.html#classification-metrics)
- [Google ML Crash Course: Accuracy, precision, recall](https://developers.google.com/machine-learning/crash-course/classification/accuracy-precision-recall)
- [Beyond Accuracy: Behavioral Testing of NLP Models (Ribeiro et al., ACL 2020)](https://aclanthology.org/2020.acl-main.442/)
