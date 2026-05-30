import "express-serve-static-core";

declare module "express-serve-static-core" {
  interface Locals {
    questionType?: string;
  }
}

export {};
