"""Design a nominal 70/30 mode splitter and verify its seed gradient."""

import numpy as np
from optifem_studio.splitter import splitter_study

model, study, seed = splitter_study(target=70, smoothing=160)
x = seed.variables
directions = np.random.default_rng(42).choice([-1.0, 1.0], size=(3, len(x)))
checks = study.check(x, directions=directions)
for row in checks:
    print(row)
if not all(row["passed"] for row in checks):
    raise RuntimeError("Review the gradient before optimizing.")

design = study.minimize(initial=x, bounds=np.tile([0.0, 1.0], (len(x), 1)), iterations=10)
loss, gradient, power = model.evaluate(variables=design.parameters)
print("Input power in output modes 1 and 2 (%)")
print("Seed", 100 * seed.powers[0])
print("Optimized", 100 * power[0])
print("Mean squared power error", design.objectives[0], loss)
print("Stopping reason", design.status)
