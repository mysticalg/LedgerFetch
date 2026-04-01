import { Queue } from "bullmq";
import { queueNames } from "@ledgerfetch/shared";

import { redis } from "./redis.js";

const newConnection = () => redis.duplicate();

export const documentProcessingQueue = new Queue(
  queueNames.documentProcessing,
  {
    connection: newConnection(),
  },
);

export const documentExportQueue = new Queue(queueNames.documentExport, {
  connection: newConnection(),
});

export const documentSyncQueue = new Queue(queueNames.documentSync, {
  connection: newConnection(),
});

