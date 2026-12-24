# Repository Coverage

[Full report](https://htmlpreview.github.io/?https://github.com/MartinPdeS/OptiFEM-Studio/blob/python-coverage-comment-action-data/htmlcov/index.html)

| Name                                |    Stmts |     Miss |   Branch |   BrPart |      Cover |   Missing |
|------------------------------------ | -------: | -------: | -------: | -------: | ---------: | --------: |
| optifem\_studio/\_\_main\_\_.py     |        3 |        3 |        2 |        0 |      0.00% |       3-6 |
| optifem\_studio/\_resources.py      |       56 |        6 |       16 |        3 |     87.50% |25-27, 30-\>38, 35, 109, 117 |
| optifem\_studio/builder.py          |      291 |       43 |      152 |       33 |     81.04% |29, 44, 51, 53, 55, 91, 95, 113, 115-123, 130, 135, 145, 180, 186, 188, 193, 199, 205, 214, 218, 239, 254-\>258, 256-\>258, 269-\>272, 281-\>287, 291-\>294, 298, 300, 303, 317, 334-339, 359-364, 374 |
| optifem\_studio/equations.py        |       82 |       13 |       54 |       13 |     80.88% |29, 39, 42, 44, 46, 57, 61, 72, 77, 81, 92, 95, 108 |
| optifem\_studio/mesh.py             |       78 |        6 |       30 |        6 |     88.89% |16, 51, 53, 72, 79, 100 |
| optifem\_studio/refinement.py       |      103 |       18 |       48 |       13 |     76.82% |68, 73, 80-\>153, 82, 85-89, 92, 98-99, 104, 126-\>138, 131-134, 135-\>138, 141-142, 145-\>144, 152 |
| optifem\_studio/server.py           |      109 |       25 |       32 |        7 |     74.47% |38, 50, 56-57, 75-76, 81-89, 109, 111, 114-122, 128-\>132, 135-136 |
| optifem\_studio/studio.py           |      235 |       34 |      102 |       25 |     80.71% |54, 79, 81, 118, 120, 122, 124, 126, 130-132, 137, 140, 149-151, 170, 198-199, 205-206, 219, 263, 266, 269, 273, 274-\>277, 283, 290, 314, 319-322, 327 |
| optifem\_studio/thermal\_history.py |       68 |        5 |       24 |        5 |     89.13% |43, 66, 81, 87, 92 |
| optifem\_studio/volume.py           |      384 |       28 |      174 |       30 |     89.61% |39, 48, 52, 56, 63, 82, 84, 111, 117, 121-123, 127, 139, 178, 190, 198, 208, 236, 320, 338-\>340, 344, 346, 398, 407, 417, 418-\>426, 437, 441, 446, 454 |
| optifem\_studio/worker.py           |       38 |       38 |       16 |        0 |      0.00% |      3-58 |
| **TOTAL**                           | **1449** |  **219** |  **650** |  **135** | **81.23%** |           |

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