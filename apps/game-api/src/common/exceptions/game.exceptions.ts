import { HttpException, HttpStatus } from '@nestjs/common';

export class InsufficientResourcesException extends HttpException {
  constructor(message = 'Insufficient resources') {
    super(
      {
        code: 'INSUFFICIENT_RESOURCES',
        message,
      },
      HttpStatus.BAD_REQUEST,
    );
  }
}

export class QueueFullException extends HttpException {
  constructor(message = 'Queue is full') {
    super(
      {
        code: 'QUEUE_FULL',
        message,
      },
      HttpStatus.BAD_REQUEST,
    );
  }
}

export class PrerequisiteNotMetException extends HttpException {
  constructor(message = 'Prerequisites not met') {
    super(
      {
        code: 'PREREQUISITE_NOT_MET',
        message,
      },
      HttpStatus.BAD_REQUEST,
    );
  }
}

export class InvalidPositionException extends HttpException {
  constructor(message = 'Invalid position') {
    super(
      {
        code: 'INVALID_POSITION',
        message,
      },
      HttpStatus.BAD_REQUEST,
    );
  }
}

export class BuildingOverlapException extends HttpException {
  constructor(message = 'Building overlaps with existing structure') {
    super(
      {
        code: 'BUILDING_OVERLAP',
        message,
      },
      HttpStatus.BAD_REQUEST,
    );
  }
}

export class BuildingLimitReachedException extends HttpException {
  constructor(message = 'Building limit reached') {
    super(
      {
        code: 'BUILDING_LIMIT_REACHED',
        message,
      },
      HttpStatus.BAD_REQUEST,
    );
  }
}

export class BuildingMaxLevelException extends HttpException {
  constructor(message = 'Building is already at max level') {
    super(
      {
        code: 'BUILDING_MAX_LEVEL',
        message,
      },
      HttpStatus.BAD_REQUEST,
    );
  }
}

export class InsufficientArmyException extends HttpException {
  constructor(message = 'Insufficient army units') {
    super(
      {
        code: 'INSUFFICIENT_ARMY',
        message,
      },
      HttpStatus.BAD_REQUEST,
    );
  }
}

export class ArmySizeExceededException extends HttpException {
  constructor(message = 'Army size limit exceeded') {
    super(
      {
        code: 'ARMY_SIZE_EXCEEDED',
        message,
      },
      HttpStatus.BAD_REQUEST,
    );
  }
}

export class CivilizationAlreadySelectedException extends HttpException {
  constructor(message = 'Civilization already selected') {
    super(
      {
        code: 'CIVILIZATION_ALREADY_SELECTED',
        message,
      },
      HttpStatus.BAD_REQUEST,
    );
  }
}

export class QuestNotCompletedException extends HttpException {
  constructor(message = 'Quest is not completed yet') {
    super(
      {
        code: 'QUEST_NOT_COMPLETED',
        message,
      },
      HttpStatus.BAD_REQUEST,
    );
  }
}

export class QuestAlreadyClaimedException extends HttpException {
  constructor(message = 'Quest reward already claimed') {
    super(
      {
        code: 'QUEST_ALREADY_CLAIMED',
        message,
      },
      HttpStatus.BAD_REQUEST,
    );
  }
}

export class InvalidCredentialsException extends HttpException {
  constructor(message = 'Invalid email or password') {
    super(
      {
        code: 'INVALID_CREDENTIALS',
        message,
      },
      HttpStatus.UNAUTHORIZED,
    );
  }
}

export class EmailAlreadyExistsException extends HttpException {
  constructor(message = 'Email already exists') {
    super(
      {
        code: 'EMAIL_ALREADY_EXISTS',
        message,
      },
      HttpStatus.BAD_REQUEST,
    );
  }
}

export class UsernameAlreadyExistsException extends HttpException {
  constructor(message = 'Username already exists') {
    super(
      {
        code: 'USERNAME_ALREADY_EXISTS',
        message,
      },
      HttpStatus.BAD_REQUEST,
    );
  }
}

export class InvalidTokenException extends HttpException {
  constructor(message = 'Invalid or expired token') {
    super(
      {
        code: 'INVALID_TOKEN',
        message,
      },
      HttpStatus.UNAUTHORIZED,
    );
  }
}

export class TokenRevokedException extends HttpException {
  constructor(message = 'Token has been revoked') {
    super(
      {
        code: 'TOKEN_REVOKED',
        message,
      },
      HttpStatus.UNAUTHORIZED,
    );
  }
}
