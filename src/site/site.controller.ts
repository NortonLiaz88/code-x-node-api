import {
  Controller,
  Get,
  Header,
  HttpStatus,
  NotFoundException,
  Param,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Response } from 'express';
import { readFileSync } from 'fs';
import { extname, join } from 'path';
import { Public } from 'src/main/usecases/auth/auth.guard';
import { pagePolicy } from 'src/web/page';
import { API_SCRIPT, GUIDE_SLUGS, guidePage, noGuidePage } from './guide-pages';
import { homePage } from './home-page';
import { STATUS_SCRIPT, statusPage } from './status-page';

const HTML = 'text/html; charset=utf-8';

const TYPES = { '.svg': 'image/svg+xml', '.webp': 'image/webp' };

const read = (name: string) => readFileSync(join(__dirname, 'files', name));

/** The only files the site gives, by name: nothing else of the disk is read. */
const FILES = new Map(
  [
    'favicon.svg',
    'lesson-path.webp',
    'lesson-explanation.webp',
    'lesson-wrong-answer.webp',
    'lesson-order-lines.webp',
    'lesson-result.webp',
    'tutor-conversation.webp',
  ].map((name) => [name, { type: TYPES[extname(name)], content: read(name) }]),
);

/** The site: the home page, the guide and the state of the service. */
@ApiExcludeController()
@Public()
@Controller()
export class SiteController {
  @Get()
  @Header('Content-Type', HTML)
  @Header('Content-Security-Policy', pagePolicy(undefined, true))
  home() {
    return homePage();
  }

  @Get('guide')
  @Header('Content-Type', HTML)
  @Header('Content-Security-Policy', pagePolicy(undefined, true))
  guide() {
    return guidePage(GUIDE_SLUGS[0]);
  }

  @Get('guide/api')
  @Header('Content-Type', HTML)
  @Header('Content-Security-Policy', pagePolicy(API_SCRIPT, true))
  api() {
    return guidePage('api');
  }

  @Get('guide/:slug')
  @Header('Content-Type', HTML)
  @Header('Content-Security-Policy', pagePolicy(undefined, true))
  guideAt(
    @Param('slug') slug: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const page = guidePage(slug);
    if (!page) res.status(HttpStatus.NOT_FOUND);
    return page ?? noGuidePage();
  }

  @Get('status')
  @Header('Content-Type', HTML)
  @Header('Content-Security-Policy', pagePolicy(STATUS_SCRIPT, true))
  status() {
    return statusPage();
  }

  @Get('site/:name')
  file(@Param('name') name: string, @Res({ passthrough: true }) res: Response) {
    const file = FILES.get(name);
    if (!file) throw new NotFoundException();
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return new StreamableFile(file.content, { type: file.type });
  }
}
