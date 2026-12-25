import { Body, Controller, Get, Header, HttpCode, Ip, NotFoundException, Param, ParseUUIDPipe, Post, StreamableFile } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { minutes, Throttle } from '@nestjs/throttler';
import {
  publicAcceptQuoteSchema,
  publicRejectQuoteSchema,
  QUOTE_TOKEN,
  type PublicAcceptQuoteInput,
  type PublicRejectQuoteInput,
} from '@motorops/shared';
import { QuotesService } from './quotes.service.js';

/** What does not look like a link is not even looked up; the answer is the same as for a link that does not exist. */
const checked = (token: string) => {
  if (!QUOTE_TOKEN.test(token)) throw new NotFoundException('Quote not found');
  return token;
};

/**
 * Quote the customer opens from their link, without a session: whoever has the link can see it and decide. The workshop
 * comes from the quote the token points to, never from the request. See docs/adr/0015.
 */
@Public()
@Controller('public/quotes/:token')
export class PublicQuotesController {
  constructor(private readonly quotes: QuotesService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 60, ttl: minutes(1) } })
  get(@Param('token') token: string) {
    return this.quotes.getPublicQuote(checked(token));
  }

  @Get('logo')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'private, max-age=86400')
  @Throttle({ default: { limit: 60, ttl: minutes(1) } })
  async logo(@Param('token') token: string) {
    const { data, mimeType } = await this.quotes.publicLogo(checked(token));
    return new StreamableFile(data, { type: mimeType, length: data.length });
  }

  /** The limit is higher than elsewhere: an inspection with many photos requests them all at once. */
  @Get('photos/:id')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'private, max-age=300')
  @Throttle({ default: { limit: 240, ttl: minutes(1) } })
  async photo(@Param('token') token: string, @Param('id', ParseUUIDPipe) id: string) {
    const { data, mimeType } = await this.quotes.publicPhoto(checked(token), id);
    return new StreamableFile(data, { type: mimeType, length: data.length });
  }

  @Post('accept')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: minutes(1) } })
  accept(@Param('token') token: string, @Ip() ip: string, @Body({ schema: publicAcceptQuoteSchema }) body: PublicAcceptQuoteInput) {
    return this.quotes.acceptPublicQuote(checked(token), body, ip);
  }

  @Post('reject')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: minutes(1) } })
  reject(@Param('token') token: string, @Ip() ip: string, @Body({ schema: publicRejectQuoteSchema }) body: PublicRejectQuoteInput) {
    return this.quotes.rejectPublicQuote(checked(token), body, ip);
  }
}
