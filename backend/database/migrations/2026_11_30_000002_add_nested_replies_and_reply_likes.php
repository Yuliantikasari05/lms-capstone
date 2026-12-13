<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('course_discussion_replies', function (Blueprint $table) {
            $table->foreignId('parent_reply_id')
                ->nullable()
                ->after('course_discussion_id')
                ->constrained('course_discussion_replies')
                ->cascadeOnDelete();
        });

        Schema::create('course_discussion_reply_likes', function (Blueprint $table) {
            $table->foreignId('course_discussion_reply_id')
                ->constrained('course_discussion_replies')
                ->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->timestamps();

            $table->primary(['course_discussion_reply_id', 'user_id']);
            $table->index('user_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('course_discussion_reply_likes');

        Schema::table('course_discussion_replies', function (Blueprint $table) {
            $table->dropForeign(['parent_reply_id']);
            $table->dropColumn('parent_reply_id');
        });
    }
};
