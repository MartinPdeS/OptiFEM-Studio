# Repository Coverage

[Full report](https://htmlpreview.github.io/?https://github.com/MartinPdeS/OptiFEM-Studio/blob/python-coverage-comment-action-data/htmlcov/index.html)

| Name                                |    Stmts |     Miss |   Branch |   BrPart |      Cover |   Missing |
|------------------------------------ | -------: | -------: | -------: | -------: | ---------: | --------: |
| optifem\_studio/\_\_main\_\_.py     |        3 |        3 |        2 |        0 |      0.00% |       3-6 |
| optifem\_studio/\_launcher.py       |       31 |       31 |        8 |        0 |      0.00% |      3-45 |
| optifem\_studio/\_resources.py      |       74 |        8 |       20 |        3 |     86.17% |25-27, 30-\>38, 35, 177, 185-187 |
| optifem\_studio/assembly.py         |       91 |       91 |       38 |        0 |      0.00% |     3-121 |
| optifem\_studio/bands.py            |       37 |        4 |       14 |        2 |     84.31% | 18-21, 42 |
| optifem\_studio/batch.py            |      100 |       26 |       36 |        9 |     71.32% |27, 32, 41, 99, 120, 134-135, 180-181, 208, 221-237, 241 |
| optifem\_studio/builder.py          |      440 |       39 |      226 |       41 |     87.09% |50, 76, 83, 85, 87, 132, 138, 156, 158-166, 173, 192, 220, 234, 250, 288-\>312, 298, 302-\>311, 310, 343, 372, 410, 432, 434, 439, 447, 456, 460, 491, 510-\>512, 513-\>516, 516-\>522, 518-\>522, 548-\>555, 563-\>565, 566-\>568, 577-\>583, 587-\>590, 625, 666, 718-\>720, 721-728 |
| optifem\_studio/channel.py          |      190 |       17 |       96 |       16 |     88.46% |11, 15, 22, 25, 28, 38, 41, 47, 52, 67, 75, 124, 134-135, 157, 166, 179 |
| optifem\_studio/diagnostics.py      |       13 |        1 |        6 |        1 |     89.47% |        39 |
| optifem\_studio/equations.py        |       94 |       14 |       58 |       14 |     81.58% |29, 39, 42, 44, 46, 57, 61, 72, 77, 81, 92, 95, 108, 114 |
| optifem\_studio/mesh.py             |      136 |       12 |       68 |       13 |     87.75% |17, 39, 41-\>43, 45, 65, 67, 75, 91, 102, 132, 143, 154, 171 |
| optifem\_studio/pack.py             |       29 |       29 |       10 |        0 |      0.00% |      3-89 |
| optifem\_studio/refinement.py       |      443 |       64 |      232 |       43 |     80.89% |91, 123, 126, 175, 180, 182, 188, 200, 219-\>426, 221, 244-245, 256, 270-272, 289-290, 295, 300-301, 312-\>322, 341-\>337, 343-\>346, 360, 365-368, 374-\>377, 391-392, 403-404, 406-\>405, 438, 524-\>561, 526, 530, 533-538, 549-\>540, 562, 572-\>exit, 590-592, 608, 610, 615-626, 630, 640, 646, 651, 678-\>680, 690-692, 694-701 |
| optifem\_studio/server.py           |      194 |       42 |       72 |       13 |     74.81% |36-\>41, 39-40, 42, 55, 74, 91, 96-107, 113, 122-128, 133, 138, 164-165, 170-178, 190, 215, 237-238 |
| optifem\_studio/studio.py           |      235 |       34 |      102 |       25 |     80.71% |54, 79, 81, 118, 120, 122, 124, 126, 130-132, 137, 140, 149-151, 170, 198-199, 205-206, 219, 263, 266, 269, 273, 274-\>277, 283, 290, 314, 319-322, 327 |
| optifem\_studio/thermal\_history.py |       69 |        5 |       24 |        5 |     89.25% |44, 67, 82, 88, 93 |
| optifem\_studio/volume.py           |      729 |       58 |      332 |       63 |     88.60% |70, 79, 98, 108, 112, 119, 152, 160, 162, 203, 218, 224, 228-230, 234, 238, 241, 255, 265, 274, 277, 292, 297, 304, 352, 364, 372, 384, 404, 519, 543, 548-\>555, 568, 671, 693-\>705, 710-\>712, 733, 735, 737, 765, 789, 792, 798, 806, 906, 915, 925, 926-\>934, 939, 948-949, 953, 957, 982, 985, 1009, 1016, 1024, 1046-\>1048, 1051, 1110-\>1112, 1150-1152, 1160-\>1162, 1163-\>1165, 1187 |
| optifem\_studio/worker.py           |       62 |       39 |       26 |        5 |     31.82% |29-35, 37-54, 56-58, 61-69, 88-91 |
| **TOTAL**                           | **2978** |  **517** | **1370** |  **253** | **79.35%** |           |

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