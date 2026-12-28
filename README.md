# Repository Coverage

[Full report](https://htmlpreview.github.io/?https://github.com/MartinPdeS/OptiFEM-Studio/blob/python-coverage-comment-action-data/htmlcov/index.html)

| Name                                |    Stmts |     Miss |   Branch |   BrPart |      Cover |   Missing |
|------------------------------------ | -------: | -------: | -------: | -------: | ---------: | --------: |
| optifem\_studio/\_\_main\_\_.py     |        3 |        3 |        2 |        0 |      0.00% |       3-6 |
| optifem\_studio/\_launcher.py       |       31 |       31 |        8 |        0 |      0.00% |      3-45 |
| optifem\_studio/\_resources.py      |       79 |        8 |       22 |        3 |     87.13% |26-28, 31-\>39, 36, 178, 190-192 |
| optifem\_studio/assembly.py         |      341 |      262 |      162 |       11 |     20.68% |31-107, 116-178, 200-206, 211-245, 250-284, 292-340, 348, 352, 355, 358, 365-\>399, 373, 377, 397-398, 405-416, 420-433 |
| optifem\_studio/bands.py            |       37 |        4 |       14 |        2 |     84.31% | 18-21, 42 |
| optifem\_studio/batch.py            |       91 |       22 |       30 |        6 |     73.55% |25, 84, 105, 161-162, 191, 204-220, 224 |
| optifem\_studio/builder.py          |      469 |       40 |      244 |       42 |     87.66% |50, 76, 83, 85, 87, 132, 138, 156, 158-166, 173, 192, 220, 234, 250, 321-\>345, 331, 335-\>344, 343, 373, 388, 417, 455, 477, 479, 484, 492, 501, 505, 536, 555-\>557, 558-\>561, 561-\>567, 563-\>567, 593-\>600, 608-\>610, 611-\>613, 622-\>628, 632-\>635, 670, 711, 763-\>765, 766-773 |
| optifem\_studio/channel.py          |      190 |       17 |       96 |       16 |     88.46% |11, 15, 22, 25, 28, 38, 41, 47, 52, 67, 75, 124, 134-135, 157, 166, 179 |
| optifem\_studio/diagnostics.py      |       13 |        1 |        6 |        1 |     89.47% |        39 |
| optifem\_studio/equations.py        |       94 |       14 |       58 |       14 |     81.58% |29, 39, 42, 44, 46, 57, 61, 72, 77, 81, 92, 95, 108, 114 |
| optifem\_studio/execution.py        |       91 |        9 |       36 |        8 |     86.61% |29, 37, 41, 62, 69, 78, 136, 162, 171 |
| optifem\_studio/flagships.py        |      208 |       29 |       66 |       11 |     83.21% |88-89, 106, 115, 119, 140, 326, 346, 351, 366, 420-\>426, 427, 511-531 |
| optifem\_studio/inverse.py          |      145 |       27 |       52 |        8 |     79.19% |39, 43, 45-46, 48, 63, 81, 83, 121-128, 147-159, 182 |
| optifem\_studio/mesh.py             |      136 |       12 |       68 |       13 |     87.75% |17, 39, 41-\>43, 45, 65, 67, 75, 91, 102, 132, 143, 154, 171 |
| optifem\_studio/pack.py             |       29 |       29 |       10 |        0 |      0.00% |      3-89 |
| optifem\_studio/port\_design.py     |       98 |       12 |       44 |       14 |     81.69% |16, 18, 45, 48, 56, 59, 64, 76, 95, 121, 124-\>126, 132-\>139, 135, 171 |
| optifem\_studio/refinement.py       |      466 |       67 |      250 |       46 |     81.15% |91, 123, 126, 176, 181, 183, 185, 187, 199, 218-\>433, 220, 243-244, 255, 269-271, 288-289, 294, 305-306, 317-\>327, 348-\>344, 350-\>353, 367, 372-375, 381-\>384, 398-399, 410-411, 413-\>412, 445, 537-\>575, 543, 546-551, 562-\>553, 586-\>exit, 606-608, 624, 626, 631-642, 646, 656, 662, 667, 683, 685, 704-\>706, 721, 732-734, 736-743, 755 |
| optifem\_studio/sensitivity.py      |       41 |        3 |       16 |        3 |     89.47% |39, 60, 94 |
| optifem\_studio/server.py           |      271 |       82 |      106 |       17 |     66.84% |38-\>43, 41-42, 44, 57, 95-118, 141-162, 169, 174-185, 188, 195, 206, 215-221, 226, 228, 234, 261-262, 267-275, 287, 312, 334-335 |
| optifem\_studio/splitter.py         |       23 |        1 |        4 |        1 |     92.59% |        42 |
| optifem\_studio/studio.py           |      235 |       34 |      102 |       25 |     80.71% |54, 79, 81, 118, 120, 122, 124, 126, 130-132, 137, 140, 149-151, 170, 198-199, 205-206, 219, 263, 266, 269, 273, 274-\>277, 283, 290, 314, 319-322, 327 |
| optifem\_studio/thermal\_history.py |       69 |        5 |       24 |        5 |     89.25% |44, 67, 82, 88, 93 |
| optifem\_studio/volume.py           |      744 |       60 |      344 |       65 |     88.51% |70, 79, 89, 100, 110, 114, 121, 154, 162, 164, 205, 220, 226, 230-232, 236, 240, 243, 257, 267, 276, 279, 294, 299, 306, 358, 383, 391, 403, 423, 538, 562, 567-\>574, 587, 690, 712-\>724, 729-\>731, 752, 754, 756, 784, 808, 811, 817, 825, 925, 934, 944, 945-\>953, 958, 968, 974-975, 979, 983, 1008, 1011, 1035, 1042, 1050, 1072-\>1074, 1077, 1138-\>1140, 1178-1180, 1190-\>1192, 1193-\>1195, 1217 |
| optifem\_studio/worker.py           |       67 |       44 |       28 |        6 |     30.53% |28-34, 36-42, 44-61, 63-65, 68-76, 95-98 |
| **TOTAL**                           | **3980** |  **816** | **1792** |  **317** | **76.18%** |           |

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