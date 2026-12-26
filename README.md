# Repository Coverage

[Full report](https://htmlpreview.github.io/?https://github.com/MartinPdeS/OptiFEM-Studio/blob/python-coverage-comment-action-data/htmlcov/index.html)

| Name                                |    Stmts |     Miss |   Branch |   BrPart |      Cover |   Missing |
|------------------------------------ | -------: | -------: | -------: | -------: | ---------: | --------: |
| optifem\_studio/\_\_main\_\_.py     |        3 |        3 |        2 |        0 |      0.00% |       3-6 |
| optifem\_studio/\_launcher.py       |       31 |       31 |        8 |        0 |      0.00% |      3-45 |
| optifem\_studio/\_resources.py      |       60 |        8 |       20 |        3 |     83.75% |25-27, 30-\>38, 35, 109, 117-119 |
| optifem\_studio/assembly.py         |       75 |       75 |       34 |        0 |      0.00% |     3-100 |
| optifem\_studio/bands.py            |       39 |        5 |       16 |        3 |     81.82% |18-21, 42, 44 |
| optifem\_studio/batch.py            |       88 |       27 |       32 |       10 |     65.83% |35, 38, 43, 68, 82, 91-92, 94, 136-137, 164, 177-193, 197 |
| optifem\_studio/builder.py          |      409 |       42 |      212 |       44 |     85.19% |52, 78, 85, 87, 89, 132, 136, 154, 156-164, 171, 189, 217, 233, 235, 261-\>275, 271, 303, 332, 368, 390, 392, 397, 403, 407, 416, 420, 451, 469-\>473, 471-\>473, 474-\>477, 477-\>483, 479-\>483, 509-\>516, 523-\>527, 525-\>527, 528-\>530, 539-\>545, 549-\>552, 571, 573, 576, 590, 615, 650-657 |
| optifem\_studio/channel.py          |      209 |       26 |      116 |       26 |     84.00% |11, 13, 17, 24, 27, 30, 39, 42, 45, 51, 56, 58, 73, 78, 83, 85, 89, 136, 146-147, 155, 167, 170, 175, 184, 197, 205-\>211 |
| optifem\_studio/equations.py        |       96 |       15 |       60 |       15 |     80.77% |29, 39, 42, 44, 46, 57, 61, 72, 77, 81, 92, 95, 108, 114, 116 |
| optifem\_studio/mesh.py             |      107 |       10 |       54 |       12 |     86.34% |16, 38, 41, 42-\>44, 46, 66, 68, 76, 92, 103, 120-\>119, 133 |
| optifem\_studio/pack.py             |       29 |       29 |       10 |        0 |      0.00% |      3-89 |
| optifem\_studio/refinement.py       |      413 |       61 |      216 |       42 |     80.45% |116, 119, 168, 173, 175, 181, 193, 212-\>399, 214, 237-238, 249, 263-265, 282-283, 288, 293-294, 326-\>322, 328-\>331, 345, 350-353, 359-\>362, 376-377, 388-389, 391-\>390, 411, 484-\>521, 486, 490, 493-498, 509-\>500, 522, 532-\>exit, 551, 566, 568, 573-584, 588, 598, 604, 609, 629-\>631, 641-643, 645-652 |
| optifem\_studio/server.py           |      186 |       46 |       64 |       12 |     72.00% |33-\>38, 36-37, 39, 69, 73-74, 91, 96-107, 109-115, 120, 125-126, 128, 138-139, 157-158, 163-171, 183, 208, 219-\>223, 226-227 |
| optifem\_studio/studio.py           |      235 |       34 |      102 |       25 |     80.71% |54, 79, 81, 118, 120, 122, 124, 126, 130-132, 137, 140, 149-151, 170, 198-199, 205-206, 219, 263, 266, 269, 273, 274-\>277, 283, 290, 314, 319-322, 327 |
| optifem\_studio/thermal\_history.py |       69 |        5 |       24 |        5 |     89.25% |44, 67, 82, 88, 93 |
| optifem\_studio/volume.py           |      725 |       66 |      338 |       67 |     87.30% |71, 80, 99, 109, 113, 120, 153, 161, 163, 203, 218, 224, 228-230, 234, 238, 241, 255, 258, 261, 276, 283, 290, 337, 349, 357, 369, 389, 504, 522, 530, 533-534, 537-\>544, 546, 559, 661, 663-\>669, 684-\>696, 701-\>703, 724, 726, 728, 741-742, 745, 760, 792-793, 872, 881, 891, 892-\>900, 905, 914-917, 921, 925, 950, 953, 977, 984, 992, 1013-\>1017, 1015-\>1017, 1020, 1078-\>1082, 1080-\>1082, 1120-1122, 1129-\>1133, 1131-\>1133, 1134-\>1136, 1154, 1157, 1162 |
| optifem\_studio/worker.py           |       56 |       33 |       28 |        6 |     34.52% |27-33, 35-46, 48-50, 53-61, 76-\>78, 82-85 |
| **TOTAL**                           | **2838** |  **516** | **1336** |  **270** | **78.20%** |           |

2 files skipped due to complete coverage.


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