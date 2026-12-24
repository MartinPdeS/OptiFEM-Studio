# Repository Coverage

[Full report](https://htmlpreview.github.io/?https://github.com/MartinPdeS/OptiFEM-Studio/blob/python-coverage-comment-action-data/htmlcov/index.html)

| Name                            |    Stmts |     Miss |   Branch |   BrPart |      Cover |   Missing |
|-------------------------------- | -------: | -------: | -------: | -------: | ---------: | --------: |
| optifem\_studio/\_\_main\_\_.py |        3 |        3 |        2 |        0 |      0.00% |       3-6 |
| optifem\_studio/\_resources.py  |       56 |        6 |       16 |        3 |     87.50% |25-27, 30-\>38, 35, 109, 117 |
| optifem\_studio/builder.py      |      282 |       37 |      148 |       32 |     82.56% |27, 42, 49, 51, 53, 87, 91, 109, 111-119, 126, 131, 141, 176, 182, 184, 189, 195, 201, 210, 214, 235, 250-\>254, 252-\>254, 265-\>268, 277-\>283, 287-\>290, 294, 296, 299, 313, 345-350, 360 |
| optifem\_studio/equations.py    |       82 |       13 |       54 |       13 |     80.88% |29, 39, 42, 44, 46, 57, 61, 72, 77, 81, 92, 95, 108 |
| optifem\_studio/mesh.py         |       78 |        6 |       30 |        6 |     88.89% |16, 51, 53, 72, 79, 100 |
| optifem\_studio/refinement.py   |      103 |       18 |       48 |       13 |     76.82% |68, 73, 80-\>153, 82, 85-89, 92, 98-99, 104, 126-\>138, 131-134, 135-\>138, 141-142, 145-\>144, 152 |
| optifem\_studio/server.py       |      101 |       17 |       28 |        7 |     81.40% |38, 50, 56-57, 75-76, 81-82, 102, 104, 107-111, 117-\>121, 124-125 |
| optifem\_studio/studio.py       |      235 |       34 |      102 |       25 |     80.71% |54, 79, 81, 118, 120, 122, 124, 126, 130-132, 137, 140, 149-151, 170, 198-199, 205-206, 219, 263, 266, 269, 273, 274-\>277, 283, 290, 314, 319-322, 327 |
| optifem\_studio/volume.py       |      370 |       27 |      166 |       29 |     89.55% |44, 48, 52, 59, 78, 80, 107, 113, 117-119, 123, 135, 174, 186, 194, 204, 232, 316, 334-\>336, 340, 342, 394, 403, 413, 414-\>422, 433, 437, 442, 450 |
| optifem\_studio/worker.py       |       25 |       25 |        8 |        0 |      0.00% |      3-45 |
| **TOTAL**                       | **1337** |  **186** |  **602** |  **128** | **82.47%** |           |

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