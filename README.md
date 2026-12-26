# Repository Coverage

[Full report](https://htmlpreview.github.io/?https://github.com/MartinPdeS/OptiFEM-Studio/blob/python-coverage-comment-action-data/htmlcov/index.html)

| Name                                |    Stmts |     Miss |   Branch |   BrPart |      Cover |   Missing |
|------------------------------------ | -------: | -------: | -------: | -------: | ---------: | --------: |
| optifem\_studio/\_\_main\_\_.py     |        3 |        3 |        2 |        0 |      0.00% |       3-6 |
| optifem\_studio/\_launcher.py       |       31 |       31 |        8 |        0 |      0.00% |      3-45 |
| optifem\_studio/\_resources.py      |       74 |        8 |       20 |        3 |     86.17% |25-27, 30-\>38, 35, 176, 184-186 |
| optifem\_studio/assembly.py         |       94 |       94 |       42 |        0 |      0.00% |     3-124 |
| optifem\_studio/bands.py            |       39 |        5 |       16 |        3 |     81.82% |18-21, 42, 44 |
| optifem\_studio/batch.py            |       88 |       27 |       32 |       10 |     65.83% |35, 38, 43, 68, 82, 91-92, 94, 136-137, 164, 177-193, 197 |
| optifem\_studio/builder.py          |      424 |       42 |      222 |       45 |     85.60% |52, 78, 85, 87, 89, 132, 138, 156, 158-166, 173, 192, 219, 233, 249, 251, 285-\>309, 295, 299-\>308, 307, 339, 368, 404, 426, 428, 433, 439, 443, 452, 456, 487, 505-\>509, 507-\>509, 510-\>513, 513-\>519, 515-\>519, 545-\>552, 559-\>563, 561-\>563, 564-\>566, 575-\>581, 585-\>588, 607, 621, 646, 682-689 |
| optifem\_studio/channel.py          |      209 |       26 |      116 |       26 |     84.00% |11, 13, 17, 24, 27, 30, 39, 42, 45, 51, 56, 58, 73, 78, 83, 85, 89, 136, 146-147, 155, 167, 170, 175, 184, 197, 205-\>211 |
| optifem\_studio/equations.py        |       96 |       15 |       60 |       15 |     80.77% |29, 39, 42, 44, 46, 57, 61, 72, 77, 81, 92, 95, 108, 114, 116 |
| optifem\_studio/mesh.py             |      110 |       10 |       58 |       13 |     86.31% |16, 38, 41, 42-\>44, 46, 66, 68, 76, 92, 103, 120-\>119, 130-\>132, 135 |
| optifem\_studio/pack.py             |       29 |       29 |       10 |        0 |      0.00% |      3-89 |
| optifem\_studio/refinement.py       |      415 |       61 |      216 |       42 |     80.51% |117, 120, 169, 174, 176, 182, 194, 213-\>401, 215, 238-239, 250, 264-266, 283-284, 289, 294-295, 327-\>323, 329-\>332, 346, 351-354, 360-\>363, 377-378, 389-390, 392-\>391, 413, 486-\>523, 488, 492, 495-500, 511-\>502, 524, 534-\>exit, 553, 568, 570, 575-586, 590, 600, 606, 611, 631-\>633, 643-645, 647-654 |
| optifem\_studio/server.py           |      196 |       47 |       70 |       13 |     72.93% |33-\>38, 36-37, 39, 69, 73-74, 91, 96-107, 113, 122-128, 133, 138-139, 141, 151-152, 170-171, 176-184, 196, 221, 232-\>236, 239-240 |
| optifem\_studio/studio.py           |      235 |       34 |      102 |       25 |     80.71% |54, 79, 81, 118, 120, 122, 124, 126, 130-132, 137, 140, 149-151, 170, 198-199, 205-206, 219, 263, 266, 269, 273, 274-\>277, 283, 290, 314, 319-322, 327 |
| optifem\_studio/thermal\_history.py |       69 |        5 |       24 |        5 |     89.25% |44, 67, 82, 88, 93 |
| optifem\_studio/volume.py           |      746 |       70 |      348 |       71 |     86.93% |71, 80, 99, 109, 113, 120, 153, 161, 163, 203, 218, 224, 228-230, 234, 238, 241, 255, 258, 261, 276, 283, 290, 337, 349, 357, 369, 389, 504, 522, 530, 533-534, 537-\>544, 546, 559, 662, 664-\>670, 685-\>697, 702-\>704, 725, 727, 729, 742-743, 746, 761, 785, 788, 794, 802, 824-825, 904, 913, 923, 924-\>932, 937, 946-949, 953, 957, 982, 985, 1009, 1016, 1024, 1045-\>1049, 1047-\>1049, 1052, 1110-\>1114, 1112-\>1114, 1152-1154, 1161-\>1165, 1163-\>1165, 1166-\>1168, 1186, 1189, 1194 |
| optifem\_studio/worker.py           |       56 |       33 |       28 |        6 |     34.52% |27-33, 35-46, 48-50, 53-61, 76-\>78, 82-85 |
| **TOTAL**                           | **2922** |  **540** | **1374** |  **277** | **77.91%** |           |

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