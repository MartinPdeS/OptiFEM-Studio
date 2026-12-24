# Repository Coverage

[Full report](https://htmlpreview.github.io/?https://github.com/MartinPdeS/OptiFEM-Studio/blob/python-coverage-comment-action-data/htmlcov/index.html)

| Name                                |    Stmts |     Miss |   Branch |   BrPart |      Cover |   Missing |
|------------------------------------ | -------: | -------: | -------: | -------: | ---------: | --------: |
| optifem\_studio/\_\_main\_\_.py     |        3 |        3 |        2 |        0 |      0.00% |       3-6 |
| optifem\_studio/\_resources.py      |       56 |        6 |       16 |        3 |     87.50% |25-27, 30-\>38, 35, 109, 117 |
| optifem\_studio/batch.py            |       64 |       21 |       24 |        9 |     63.64% |31, 34, 39, 61, 67-68, 70, 100-101, 105, 113-122, 126 |
| optifem\_studio/builder.py          |      292 |       43 |      152 |       33 |     81.08% |29, 44, 51, 53, 55, 95, 99, 117, 119-127, 134, 139, 149, 184, 190, 192, 197, 203, 209, 218, 222, 243, 258-\>262, 260-\>262, 276-\>279, 288-\>294, 298-\>301, 305, 307, 310, 324, 341-346, 366-371, 381 |
| optifem\_studio/equations.py        |       82 |       13 |       54 |       13 |     80.88% |29, 39, 42, 44, 46, 57, 61, 72, 77, 81, 92, 95, 108 |
| optifem\_studio/mesh.py             |       93 |        9 |       42 |       11 |     85.19% |16, 38, 41, 42-\>44, 44-\>49, 46, 66, 68, 87, 94, 115 |
| optifem\_studio/refinement.py       |      173 |       30 |       90 |       22 |     76.43% |73, 78, 86-\>221, 88, 91-\>125, 102, 104-105, 110-119, 124, 129, 135-136, 141, 152, 165-166, 189, 194-197, 203-\>206, 209-210, 213-\>212, 220, 221-\>235 |
| optifem\_studio/server.py           |      152 |       29 |       44 |        8 |     77.04% |30-\>35, 33-34, 36, 66, 83, 91-98, 102-103, 121-122, 127-135, 147, 172, 183-\>187, 190-191 |
| optifem\_studio/studio.py           |      235 |       34 |      102 |       25 |     80.71% |54, 79, 81, 118, 120, 122, 124, 126, 130-132, 137, 140, 149-151, 170, 198-199, 205-206, 219, 263, 266, 269, 273, 274-\>277, 283, 290, 314, 319-322, 327 |
| optifem\_studio/thermal\_history.py |       68 |        5 |       24 |        5 |     89.13% |43, 66, 81, 87, 92 |
| optifem\_studio/volume.py           |      511 |       51 |      238 |       45 |     86.65% |46, 55, 59, 63, 70, 90-93, 96, 98, 125, 131, 135-137, 141, 145, 148, 158, 161, 164, 178, 185, 219, 231, 239, 249, 289, 311, 314-315, 318-\>323, 329, 400, 419-\>424, 429-\>431, 435, 437, 489, 498, 508, 509-\>517, 528-531, 535, 539, 556, 564, 645-647, 667, 670, 673 |
| optifem\_studio/worker.py           |       53 |       53 |       26 |        0 |      0.00% |      3-82 |
| **TOTAL**                           | **1784** |  **297** |  **814** |  **174** | **79.33%** |           |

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