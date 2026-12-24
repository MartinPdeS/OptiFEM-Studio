# Repository Coverage

[Full report](https://htmlpreview.github.io/?https://github.com/MartinPdeS/OptiFEM-Studio/blob/python-coverage-comment-action-data/htmlcov/index.html)

| Name                                |    Stmts |     Miss |   Branch |   BrPart |      Cover |   Missing |
|------------------------------------ | -------: | -------: | -------: | -------: | ---------: | --------: |
| optifem\_studio/\_\_main\_\_.py     |        3 |        3 |        2 |        0 |      0.00% |       3-6 |
| optifem\_studio/\_resources.py      |       56 |        6 |       16 |        3 |     87.50% |25-27, 30-\>38, 35, 109, 117 |
| optifem\_studio/batch.py            |       64 |       21 |       24 |        9 |     63.64% |31, 34, 39, 61, 67-68, 70, 100-101, 105, 113-122, 126 |
| optifem\_studio/builder.py          |      292 |       43 |      152 |       33 |     81.08% |29, 44, 51, 53, 55, 93, 97, 115, 117-125, 132, 137, 147, 182, 188, 190, 195, 201, 207, 216, 220, 241, 256-\>260, 258-\>260, 274-\>277, 286-\>292, 296-\>299, 303, 305, 308, 322, 339-344, 364-369, 379 |
| optifem\_studio/equations.py        |       82 |       13 |       54 |       13 |     80.88% |29, 39, 42, 44, 46, 57, 61, 72, 77, 81, 92, 95, 108 |
| optifem\_studio/mesh.py             |       78 |        6 |       30 |        6 |     88.89% |16, 51, 53, 72, 79, 100 |
| optifem\_studio/refinement.py       |      163 |       29 |       84 |       21 |     75.71% |73, 78, 86-\>209, 88, 91-\>120, 97, 99-100, 105-114, 119, 124, 130-131, 136, 153-154, 177, 182-185, 191-\>194, 197-198, 201-\>200, 208, 209-\>223 |
| optifem\_studio/server.py           |      136 |       21 |       36 |        8 |     81.98% |30-\>35, 33-34, 36, 66, 78, 84-85, 103-104, 109-117, 129, 154, 165-\>169, 172-173 |
| optifem\_studio/studio.py           |      235 |       34 |      102 |       25 |     80.71% |54, 79, 81, 118, 120, 122, 124, 126, 130-132, 137, 140, 149-151, 170, 198-199, 205-206, 219, 263, 266, 269, 273, 274-\>277, 283, 290, 314, 319-322, 327 |
| optifem\_studio/thermal\_history.py |       68 |        5 |       24 |        5 |     89.13% |43, 66, 81, 87, 92 |
| optifem\_studio/volume.py           |      446 |       36 |      208 |       38 |     88.69% |42, 51, 55, 59, 66, 87, 89, 116, 122, 126-128, 132, 136, 139, 149, 152, 155, 169, 208, 220, 228, 238, 275, 359, 377-\>379, 383, 385, 437, 446, 456, 457-\>465, 477, 481, 499, 507, 587, 589, 591 |
| optifem\_studio/worker.py           |       46 |       46 |       20 |        0 |      0.00% |      3-75 |
| **TOTAL**                           | **1671** |  **263** |  **752** |  **161** | **80.44%** |           |

1 file skipped due to complete coverage.


## Setup coverage badge

Below are examples of the badges you can use in your main branch `README` file.

### Direct image

[![Coverage badge](https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/python-coverage-comment-action-data/badge.svg)](https://htmlpreview.github.io/?https://github.com/MartinPdeS/OptiFEM-Studio/blob/python-coverage-comment-action-data/htmlcov/index.html)

This is the one to use if your repository is private or if you don't want to customize anything.

### [Shields.io](https://shields.io) Json Endpoint

[![Coverage badge](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/python-coverage-comment-action-data/endpoint.json)](https://htmlpreview.github.io/?https://github.com/MartinPdeS/OptiFEM-Studio/blob/python-coverage-comment-action-data/htmlcov/index.html)

Using this one will allow you to [customize](https://shields.io/endpoint) the look of your badge.
It won't work with private repositories. It won't be refreshed more than once per five minutes.

### [Shields.io](https://shields.io) Dynamic Badge

[![Coverage badge](https://img.shields.io/badge/dynamic/json?color=brightgreen&label=coverage&query=%24.message&url=https%3A%2F%2Fraw.githubusercontent.com%2FMartinPdeS%2FOptiFEM-Studio%2Fpython-coverage-comment-action-data%2Fendpoint.json)](https://htmlpreview.github.io/?https://github.com/MartinPdeS/OptiFEM-Studio/blob/python-coverage-comment-action-data/htmlcov/index.html)

This one will always be the same color. It won't work for private repos. I'm not even sure why we included it.

## What is that?

This branch is part of the
[python-coverage-comment-action](https://github.com/marketplace/actions/python-coverage-comment)
GitHub Action. All the files in this branch are automatically generated and may be
overwritten at any moment.