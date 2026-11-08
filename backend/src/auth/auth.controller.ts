
import type { Request, Response, NextFunction } from 'express';

import {
  registerSchema,
  loginSchema,
} from './auth.schemas.js';

import {
  AuthError,
  registerUser,
  loginUser,
} from './auth.service.js';

export async function registerController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const result = registerSchema.safeParse(req.body);

    if (!result.success) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Please check your registration details',
          details: result.error.flatten().fieldErrors,
        },
      });
      return;
    }

    const user = await registerUser(result.data);

    res.status(201).json({
      message: 'Account registered successfully',
      user,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      res.status(error.statusCode).json({
        error: {
          code: 'AUTH_ERROR',
          message: error.message,
        },
      });
      return;
    }

    next(error);
  }
}

export async function loginController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const result = loginSchema.safeParse(req.body);

    if (!result.success) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Please enter valid login details',
          details: result.error.flatten().fieldErrors,
        },
      });
      return;
    }

    const resultData = await loginUser(result.data);

    res.status(200).json({
      message: 'Login successful',
      ...resultData,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      res.status(error.statusCode).json({
        error: {
          code: 'AUTH_ERROR',
          message: error.message,
        },
      });
      return;
    }

    next(error);
  }
}
