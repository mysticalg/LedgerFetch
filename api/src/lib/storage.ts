import {
  CreateBucketCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import { config } from "../config.js";

export const s3 = new S3Client({
  region: config.S3_REGION,
  endpoint: config.S3_ENDPOINT,
  forcePathStyle: config.S3_FORCE_PATH_STYLE,
  credentials: {
    accessKeyId: config.S3_ACCESS_KEY_ID,
    secretAccessKey: config.S3_SECRET_ACCESS_KEY,
  },
});

export const ensureBucket = async () => {
  try {
    await s3.send(new HeadBucketCommand({ Bucket: config.S3_BUCKET }));
  } catch {
    await s3.send(new CreateBucketCommand({ Bucket: config.S3_BUCKET }));
  }
};

export const uploadObject = async (input: {
  storageKey: string;
  body: Buffer;
  contentType: string;
}) => {
  await s3.send(
    new PutObjectCommand({
      Bucket: config.S3_BUCKET,
      Key: input.storageKey,
      Body: input.body,
      ContentType: input.contentType,
    }),
  );
};

export const getObjectDownloadUrl = async (storageKey: string) =>
  getSignedUrl(
    s3,
    new GetObjectCommand({
      Bucket: config.S3_BUCKET,
      Key: storageKey,
    }),
    { expiresIn: 60 * 60 },
  );

