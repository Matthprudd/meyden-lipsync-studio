# OpenCV face detector parameters

The original model `lbpcascade_frontalface.xml` comes from:
https://github.com/opencv/opencv/blob/4.x/data/lbpcascades/lbpcascade_frontalface.xml
Git blob: `59850cb9c06de9941f4c1ecbf2c054e476c9b5c7`.

OpenCV 4.x repository license: Apache License 2.0 (see LICENSE.txt).
The original XML is provided with its original header; MEYDEN transforms its numeric
parameters into JavaScript for use by an independently implemented inference reader.
OpenCV is not the author of the MEYDEN mouth estimator, tracker, masking, or UI.
No endorsement is implied. The face detector is a pretrained frontal-face classifier,
not a landmark or lip-sync model.
